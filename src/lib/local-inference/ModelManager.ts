/**
 * ModelManager — Download orchestration, blob URL management, status tracking.
 *
 * Singleton service that coordinates model downloads, caches blob URLs,
 * and provides readiness checks for the engine layer.
 */

import { getManifestEntry, getModelDownloadUrl, selectVariant, getBaselineVariant, type ModelFileEntry,} from './modelManifest';
import * as storage from './modelStorage';
import type { ModelMetadata } from './modelStorage';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface DownloadProgress {
  modelId: string;
  downloadedBytes: number;
  totalBytes: number;
  currentFile: string;
  percent: number;
}

type ProgressCallback = (progress: DownloadProgress) => void;

// ─── Singleton ───────────────────────────────────────────────────────────────

let instance: ModelManager | null = null;

export class ModelManager {
  private activeDownloads = new Map<string, AbortController>();

  static getInstance(): ModelManager {
    if (!instance) {
      instance = new ModelManager();
    }
    return instance;
  }

  // ─── Download ────────────────────────────────────────────────────────────

  /**
   * Download a model (ASR, TTS, or translation).
   * Selects the optimal variant for the current device, fetches each file
   * with streaming progress, stores Blobs in IndexedDB.
   * Skips files that are already stored (resume on retry).
   *
   * Returns the variant key that was downloaded.
   */
  async downloadModel(
    modelId: string,
    onProgress?: ProgressCallback,
  ): Promise<string> {
    const entry = getManifestEntry(modelId);
    if (!entry) throw new Error(`Unknown model: ${modelId}`);

    // Select optimal variant for this device
    const variantKey = selectVariant(entry, this.getDeviceFeatures());
    const variant = entry.variants[variantKey];

    if (!variant.files.length || (!entry.cdnPath && !entry.hfModelId)) {
      throw new Error(`Model ${modelId} variant ${variantKey} has no download path`);
    }

    // Set up cancellation
    const controller = new AbortController();
    this.activeDownloads.set(modelId, controller);

    // Calculate total bytes
    const totalBytes = variant.files.reduce((sum, f) => sum + f.sizeBytes, 0);
    let downloadedBytes = 0;
    let version = '1';

    try {
      // Get current metadata if it exists
      const currentMetadata = await storage.getMetadata(modelId);
      version = currentMetadata?.version || '1';
      
      // Update metadata to downloading
      await storage.setMetadata(modelId, {
        modelId,
        status: 'downloading',
        downloadedAt: null,
        totalSizeBytes: totalBytes,
        version: version,
        variant: variantKey,
      });

      for (const file of variant.files) {
        // Check cancellation
        if (controller.signal.aborted) {
          throw new DOMException('Download cancelled', 'AbortError');
        }

        // Skip already-stored files (resume support)
        if (await storage.hasFile(modelId, file.filename)) {
          downloadedBytes += file.sizeBytes;
          onProgress?.({
            modelId,
            downloadedBytes,
            totalBytes,
            currentFile: file.filename,
            percent: Math.round((downloadedBytes / totalBytes) * 100),
          });
          continue;
        }

        // Fetch with streaming progress
        const url = getModelDownloadUrl(entry, file.filename);
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`Failed to fetch ${file.filename}: ${response.status}`);
        }

        const blob = await this.streamResponseToBlob(
          response,
          file.sizeBytes,
          controller.signal,
          (fileDownloaded) => {
            onProgress?.({
              modelId,
              downloadedBytes: downloadedBytes + fileDownloaded,
              totalBytes,
              currentFile: file.filename,
              percent: Math.round(((downloadedBytes + fileDownloaded) / totalBytes) * 100),
            });
          },
        );

        // Validate downloaded content before storing
        const ext = file.filename.split('.').pop()?.toLowerCase();
        const header = new Uint8Array(await blob.slice(0, 4).arrayBuffer());

        // 1. HTML check — any file type could get a 404/error HTML page from CDN
        if (header[0] === 0x3C) { // '<' = HTML
          throw new Error(
            `Invalid file ${file.filename}: received HTML instead of expected content (likely 404 or CDN error)`
          );
        }

        // 2. Size check for files with known sizes (sizeBytes > 0 in manifest)
        // Using a more lenient threshold to accommodate variations in file sizes
        // Skip size check for JSON files as they can vary significantly in size
        if (file.sizeBytes > 0
            && ext !== 'json'
            && Math.abs(blob.size - file.sizeBytes) / file.sizeBytes > 0.8) {
          throw new Error(
            `Size mismatch for ${file.filename}: expected ~${file.sizeBytes} bytes, got ${blob.size} bytes`
          );
        }

        // 3. WASM magic number check
        if (ext === 'wasm'
            && !(header[0] === 0x00 && header[1] === 0x61 && header[2] === 0x73 && header[3] === 0x6D)) {
          throw new Error(
            `Invalid WASM file ${file.filename}: missing WASM magic number`
          );
        }

        // 4. JSON structure check — must be parseable JSON
        if (ext === 'json') {
          try {
            const text = await blob.text();
            JSON.parse(text);
          } catch {
            throw new Error(
              `Invalid JSON file ${file.filename}: content is not valid JSON`
            );
          }
        }

        await storage.storeFile(modelId, file.filename, blob);
        downloadedBytes += file.sizeBytes;
      }

      // Mark complete
      await storage.setMetadata(modelId, {
        modelId,
        status: 'downloaded',
        downloadedAt: Date.now(),
        totalSizeBytes: totalBytes,
        version: version,
        variant: variantKey,
      });

      return variantKey;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        // Cancelled — leave partial files for resume
        throw err;
      }
      // Mark error
      await storage.setMetadata(modelId, {
        modelId,
        status: 'error',
        downloadedAt: null,
        totalSizeBytes: totalBytes,
        version: version,
        variant: variantKey,
      });
      throw err;
    } finally {
      this.activeDownloads.delete(modelId);
    }
  }

  /** Cancel an in-progress download */
  cancelDownload(modelId: string): void {
    const controller = this.activeDownloads.get(modelId);
    if (controller) {
      controller.abort();
      this.activeDownloads.delete(modelId);
    }
  }

  // ─── Blob URL Management ─────────────────────────────────────────────────

  /**
   * Read model files from IndexedDB or local filesystem and create object URLs.
   * Returns a map of filename → blob URL.
   * Caller MUST call revokeBlobUrls() after the worker loads.
   */
  async getModelBlobUrls(modelId: string): Promise<Record<string, string>> {
    const entry = getManifestEntry(modelId);
    if (!entry) return {};
    const variantKey = getBaselineVariant(entry);
    const variant = entry.variants[variantKey];
    if (!variant) return {};

    const urls: Record<string, string> = {};
    const missingFiles: string[] = [];
    
    for (const file of variant.files) {
      try {
        // 首先尝试从 IndexedDB 加载模型文件
        let blob = await storage.getFile(modelId, file.filename);
        
        // 如果 IndexedDB 中没有，则尝试从本地文件系统加载
        if (!blob) {
          const filePath = `/src/models/${modelId}/${file.filename}`;
          const response = await fetch(filePath);
          
          if (response.ok) {
            // 检查Content-Type，确保不是HTML错误页面
            const contentType = response.headers.get('content-type');
            const isHtml = contentType?.includes('text/html');
            
            if (!isHtml) {
              blob = await response.blob();
            }
          }
        }
        
        if (blob) {
          // 检查blob大小，如果是0字节，可能是错误页面
          if (blob.size === 0) {
            missingFiles.push(file.filename);
            console.warn(`Failed to load model file ${file.filename}: Empty file`);
            continue;
          }
          
          // 对于JSON文件，验证其有效性
          if (file.filename.endsWith('.json')) {
            try {
              const text = await blob.text();
              JSON.parse(text);
            } catch (error) {
              missingFiles.push(file.filename);
              console.warn(`Failed to load model file ${file.filename}: Invalid JSON content`);
              continue;
            }
          }
          
          // Re-wrap with correct MIME type so WebAssembly.instantiateStreaming
          // works for .wasm files (requires Content-Type: application/wasm)
          const typed = blob.type
            ? blob
            : new Blob([blob], { type: ModelManager.getMimeType(file.filename) });
          urls[file.filename] = URL.createObjectURL(typed);
        } else {
          missingFiles.push(file.filename);
          console.warn(`Failed to load model file ${file.filename}: File not found`);
        }
      } catch (error) {
        missingFiles.push(file.filename);
        console.error(`Failed to load model file ${file.filename}:`, error);
      }
    }
    
    if (missingFiles.length > 0) {
      console.warn(`Model ${modelId} is missing some files: ${missingFiles.join(', ')}`);
      console.warn(`The model may not work correctly. Please ensure all required files are included in the project.`);
    }
    
    return urls;
  }

  /** Revoke blob URLs to free memory */
  revokeBlobUrls(urls: Record<string, string>): void {
    for (const url of Object.values(urls)) {
      URL.revokeObjectURL(url);
    }
  }

  // ─── Variant Info ──────────────────────────────────────────────────────────

  /**
   * Get the variant info for a downloaded model.
   * Used by engines to pass the correct dtype to workers.
   */
  async getModelVariantInfo(modelId: string): Promise<{
    variantKey: string;
    dtype: string | Record<string, string>;
    files: ModelFileEntry[];
  }> {
    const entry = getManifestEntry(modelId);
    if (!entry) throw new Error(`Unknown model: ${modelId}`);
    // Always use baseline variant to ensure compatibility with local model files
    const variantKey = getBaselineVariant(entry);
    const variant = entry.variants[variantKey];
    if (!variant) throw new Error(`Unknown variant "${variantKey}" for model ${modelId}`);
    return { variantKey, dtype: variant.dtype, files: variant.files };
  }

  // ─── Status Queries ──────────────────────────────────────────────────────

  /** Check if a model is ready (compatible variant, all files present) */
  async isModelReady(modelId: string): Promise<boolean> {
    const entry = getManifestEntry(modelId);
    if (!entry) return false;

    const variantKey = getBaselineVariant(entry);
    const variant = entry.variants[variantKey];
    if (!variant) return false;

    // Incompatibility check: variant requires features this device doesn't have
    const deviceFeatures = this.getDeviceFeatures();
    if (variant.requiredFeatures?.some(f => !deviceFeatures.includes(f))) return false;

    // 检查所有必要的文件是否存在于 IndexedDB 或本地文件系统
    for (const file of variant.files) {
      try {
        // 首先检查 IndexedDB
        const existsInStorage = await storage.hasFile(modelId, file.filename);
        if (existsInStorage) {
          continue;
        }
        
        // 如果 IndexedDB 中没有，则检查本地文件系统
        const filePath = `/src/models/${modelId}/${file.filename}`;
        const response = await fetch(filePath);
        
        // 检查响应状态和内容类型
        if (!response.ok) {
          return false;
        }
        
        // 检查Content-Type，确保不是HTML错误页面
        const contentType = response.headers.get('content-type');
        const isHtml = contentType?.includes('text/html');
        if (isHtml) {
          return false;
        }
        
        const blob = await response.blob();
        if (blob.size === 0) {
          return false;
        }
      } catch (error) {
        return false;
      }
    }

    return true;
  }

  /** Delete a model from IndexedDB */
  async deleteModel(modelId: string): Promise<void> {
    await storage.deleteModel(modelId);
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private static getMimeType(filename: string): string {
    if (filename.endsWith('.wasm')) return 'application/wasm';
    if (filename.endsWith('.json')) return 'application/json';
    return 'application/octet-stream';
  }

  /**
   * Stream a fetch response into a Blob with byte-level progress.
   */
  private async streamResponseToBlob(
    response: Response,
    _expectedSize: number,
    signal: AbortSignal,
    onFileProgress: (downloaded: number) => void,
  ): Promise<Blob> {
    const reader = response.body?.getReader();
    if (!reader) {
      // Fallback: no streaming support
      const blob = await response.blob();
      onFileProgress(blob.size);
      return blob;
    }

    const chunks: BlobPart[] = [];
    let downloaded = 0;

    while (true) {
      if (signal.aborted) {
        reader.cancel();
        throw new DOMException('Download cancelled', 'AbortError');
      }

      const { done, value } = await reader.read();
      if (done) break;

      chunks.push(value);
      downloaded += value.byteLength;
      onFileProgress(downloaded);
    }

    return new Blob(chunks);
  }

  /** Get device features for variant selection */
  private getDeviceFeatures(): string[] {
    const features: string[] = [];
    
    // Check for WebGPU support
    if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
      features.push('webgpu');
    }
    
    // Check for WebAssembly SIMD support
    if (typeof WebAssembly !== 'undefined') {
      try {
        // Use compile instead of compileSync for better compatibility
        const module = new WebAssembly.Module(new Uint8Array([0x00, 0x61, 0x73, 0x6D, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00, 0x02, 0x0F, 0x01, 0x03, 0x65, 0x6E, 0x76, 0x07, 0x73, 0x69, 0x6D, 0x64, 0x61, 0x74, 0x61, 0x00, 0x00, 0x03, 0x02, 0x01, 0x00, 0x04, 0x05, 0x01, 0x70, 0x01, 0x00, 0x01, 0x05, 0x03, 0x01, 0x00, 0x00, 0x06, 0x06, 0x01, 0x73, 0x00, 0x00, 0x00, 0x00, 0x07, 0x08, 0x01, 0x04, 0x6D, 0x61, 0x69, 0x6E, 0x00, 0x00, 0x0A, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x41, 0x00, 0x0B]));
        const instance = new WebAssembly.Instance(module);
        features.push('simd');
      } catch {
        // SIMD not supported
      }
    }
    
    return features;
  }
}
