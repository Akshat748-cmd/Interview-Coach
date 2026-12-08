import { useCallback, useEffect, useRef, useState } from "react";
import { useMicLevel } from "./useMicLevel";

/* Browser speech recognition (Chrome / Edge). Gives a live transcript while recording,
   which the backend uses until a server-side STT provider is wired in. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechRec = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = (typeof window !== "undefined" ? window : {}) as any;
const SpeechRecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;

export const MAX_SECONDS = 120;

export function useRecorder(lang = "en-IN") {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recRef = useRef<SpeechRec>(null);
  const timerRef = useRef<number | null>(null);
  const finalRef = useRef("");
  const audioRef = useRef<Blob | null>(null);
  const stopResolverRef = useRef<((blob: Blob | null) => void) | null>(null);

  const micLevel = useMicLevel(stream, recording);

  const stopSpeech = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      /* already stopped */
    }
    recRef.current = null;
  }, []);

  const stop = useCallback((): Promise<Blob | null> => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopSpeech();
    setRecording(false);

    const media = mediaRef.current;
    if (media && media.state === "recording") {
      return new Promise<Blob | null>((resolve) => {
        stopResolverRef.current = resolve;
        try {
          media.stop();
        } catch {
          stopResolverRef.current = null;
          resolve(audioRef.current);
        }
      });
    }
    return Promise.resolve(audioRef.current);
  }, [stopSpeech]);

  const start = useCallback(async () => {
    setError(null);
    setMicDenied(false);
    setAudio(null);
    audioRef.current = null;
    setTranscript("");
    finalRef.current = "";
    chunksRef.current = [];
    setSeconds(0);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicDenied(true);
      setError("Microphone recording is unavailable in this browser. Type your answer below instead.");
      return;
    }

    let mediaStream: MediaStream;
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMicDenied(true);
      setError("Microphone access denied. Allow the mic in your browser, or type your answer below.");
      return;
    }

    let media: MediaRecorder;
    try {
      media = new MediaRecorder(mediaStream);
    } catch {
      mediaStream.getTracks().forEach((t) => t.stop());
      setMicDenied(true);
      setError("Audio recording is not supported in this browser. Type your answer below.");
      return;
    }

    streamRef.current = mediaStream;
    setStream(mediaStream);

    media.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    media.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: media.mimeType || "audio/webm" });
      audioRef.current = blob;
      setAudio(blob);
      mediaStream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStream(null);
      stopResolverRef.current?.(blob);
      stopResolverRef.current = null;
    };

    media.start();
    mediaRef.current = media;

    if (SpeechRecognitionCtor) {
      const rec: SpeechRec = new SpeechRecognitionCtor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rec.onresult = (e: any) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalRef.current += r[0].transcript + " ";
          else interim += r[0].transcript;
        }
        setTranscript((finalRef.current + interim).trim());
      };
      rec.onerror = () => {
        /* keep recording audio even if live captions fail */
      };
      try {
        rec.start();
        recRef.current = rec;
      } catch {
        /* ignore */
      }
    }

    setRecording(true);
    const started = Date.now();
    timerRef.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) {
        void stop();
      }
    }, 250);
  }, [lang, stop]);

  const reset = useCallback(() => {
    void stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
    audioRef.current = null;
    setAudio(null);
    setTranscript("");
    finalRef.current = "";
    setSeconds(0);
    setError(null);
  }, [stop]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      stopSpeech();
      if (mediaRef.current?.state === "recording") {
        try {
          mediaRef.current.stop();
        } catch {
          /* ignore */
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopSpeech]);

  return {
    recording,
    seconds,
    audio,
    transcript,
    setTranscript,
    error,
    micDenied,
    micLevel,
    start,
    stop,
    reset,
    liveCaptions: Boolean(SpeechRecognitionCtor),
  };
}
