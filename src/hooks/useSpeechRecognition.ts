import { useState, useCallback, useRef, useEffect } from 'react';
import { AsrEngine } from '../lib/local-inference/engine/AsrEngine';

interface UseSpeechRecognitionReturn {
  isListening: boolean;
  transcript: string;
  startListening: () => Promise<void>;
  stopListening: () => void;
  error: string | null;
}

export function useSpeechRecognition(): UseSpeechRecognitionReturn {
  const [isListening, setIsListening] = useState(false);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const asrEngineRef = useRef<AsrEngine | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);

  const startListening = useCallback(async () => {
    try {
      setError(null);
      setFinalTranscript('');
      setInterimTranscript('');
      
      // Get ASR engine singleton instance
      const asrEngine = AsrEngine.getInstance();
      asrEngineRef.current = asrEngine;
      
      // Set up callbacks
      asrEngine.onResult = (result) => {
        setFinalTranscript(prev => prev + result.text);
        setInterimTranscript('');
      };
      asrEngine.onPartialResult = (text) => {
        setInterimTranscript(text);
      };
      asrEngine.onError = (err) => {
        setError(err);
        setIsListening(false);
      };

      // Load default ASR model
      try {
        await asrEngine.init('whisper-tiny-webgpu', undefined, 'auto');
      } catch (err) {
        console.error('Error loading ASR model:', err);
        setError('Failed to load ASR model');
        return;
      }

      // Get microphone stream
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000
        }
      });
      streamRef.current = stream;

      // Set up audio processing
      const audioContext = new AudioContext({ sampleRate: 16000 });
      audioContextRef.current = audioContext;
      const analyser = audioContext.createAnalyser();
      analyserRef.current = analyser;
      const source = audioContext.createMediaStreamSource(stream);
      
      // Set isListening to true before starting audio processing
      setIsListening(true);

      // Create script processor to get audio samples
      const scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);
      scriptProcessorRef.current = scriptProcessor;

      scriptProcessor.onaudioprocess = (event) => {
        if (!asrEngineRef.current) return;
        
        // Get audio samples
        const inputData = event.inputBuffer.getChannelData(0);
        
        // Convert float32 to int16
        const int16Data = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          const sample = Math.max(-1, Math.min(1, inputData[i]));
          int16Data[i] = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        }
        
        // Feed audio to ASR engine
        asrEngineRef.current.feedAudio(int16Data, 16000);
      };

      // Connect audio nodes
      source.connect(analyser);
      analyser.connect(scriptProcessor);
      scriptProcessor.connect(audioContext.destination);
    } catch (err) {
      console.error('Error starting speech recognition:', err);
      setError('Failed to access microphone');
    }
  }, []);

  const stopListening = useCallback(() => {
    // Flush any pending audio
    if (asrEngineRef.current) {
      asrEngineRef.current.flush();
    }

    // Clean up audio processing
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    setIsListening(false);
  }, []);



  useEffect(() => {
    return () => {
      stopListening();
      // Don't dispose the singleton instance, just clear the reference
      asrEngineRef.current = null;
    };
  }, [stopListening]);

  // Combine final and interim transcripts for real-time display
  const transcript = finalTranscript + interimTranscript;

  return {
    isListening,
    transcript,
    startListening,
    stopListening,
    error
  };
}