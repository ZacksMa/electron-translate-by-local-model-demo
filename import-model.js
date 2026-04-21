/**
 * Import model files from local filesystem to IndexedDB
 * This script should be run in the browser console after the app has loaded
 */

async function importModel(modelId, modelPath) {
  console.log(`Importing model ${modelId} from ${modelPath}...`);
  
  // Get model manifest entry
  const response = await fetch('/src/lib/local-inference/modelManifest.ts');
  const manifestContent = await response.text();
  
  // Extract the manifest object (simple parsing)
  const manifestMatch = manifestContent.match(/const manifest: ModelManifestEntry\[\] = (\[.+\]);/s);
  if (!manifestMatch) {
    console.error('Could not find manifest in modelManifest.ts');
    return;
  }
  
  // Evaluate the manifest (safe in this context)
  const manifest = eval(manifestMatch[1]);
  const entry = manifest.find(m => m.modelId === modelId);
  if (!entry) {
    console.error(`Model ${modelId} not found in manifest`);
    return;
  }
  
  // Get baseline variant
  const variantKey = entry.variants['q4'] ? 'q4' : Object.keys(entry.variants)[0];
  const variant = entry.variants[variantKey];
  if (!variant) {
    console.error(`No variant found for model ${modelId}`);
    return;
  }
  
  console.log(`Using variant: ${variantKey}`);
  
  // Calculate total size
  const totalSizeBytes = variant.files.reduce((sum, f) => sum + f.sizeBytes, 0);
  
  // Set metadata to downloading
  await window.storage.setMetadata(modelId, {
    modelId,
    status: 'downloading',
    downloadedAt: null,
    totalSizeBytes,
    version: '1',
    variant: variantKey,
  });
  
  let downloadedBytes = 0;
  
  // Import each file
  for (const file of variant.files) {
    console.log(`Importing file: ${file.filename}`);
    
    try {
      // Fetch the file from local filesystem
      const filePath = `${modelPath}/${file.filename}`;
      const fileResponse = await fetch(filePath);
      
      if (!fileResponse.ok) {
        throw new Error(`Failed to fetch ${file.filename}: ${fileResponse.status}`);
      }
      
      const blob = await fileResponse.blob();
      
      // Validate the file
      if (file.filename.endsWith('.json')) {
        try {
          const text = await blob.text();
          JSON.parse(text);
        } catch (error) {
          throw new Error(`Invalid JSON file ${file.filename}`);
        }
      }
      
      // Store the file in IndexedDB
      await window.storage.storeFile(modelId, file.filename, blob);
      downloadedBytes += file.sizeBytes;
      
      console.log(`Imported ${file.filename} (${blob.size} bytes)`);
    } catch (error) {
      console.error(`Failed to import ${file.filename}:`, error);
      
      // Set metadata to error
      await window.storage.setMetadata(modelId, {
        modelId,
        status: 'error',
        downloadedAt: null,
        totalSizeBytes,
        version: '1',
        variant: variantKey,
      });
      
      return;
    }
  }
  
  // Set metadata to downloaded
  await window.storage.setMetadata(modelId, {
    modelId,
    status: 'downloaded',
    downloadedAt: Date.now(),
    totalSizeBytes,
    version: '1',
    variant: variantKey,
  });
  
  console.log(`Model ${modelId} imported successfully!`);
  
  // Verify the import
  const hasAllFiles = await window.storage.hasAllFiles(modelId, variant.files.map(f => f.filename));
  console.log(`All files present: ${hasAllFiles}`);
  
  return hasAllFiles;
}

// Make storage available globally for the script
if (typeof window !== 'undefined') {
  // Import storage module dynamically
  import('/src/lib/local-inference/modelStorage.ts').then(module => {
    window.storage = module;
    console.log('Storage module loaded. Ready to import models.');
    console.log('To import qwen3-0.6b model, run: importModel("qwen3-0.6b", "/src/models/qwen3-0.6b")');
  });
}
