import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client";

export default function FaceVerificationModal({ open, onClose, onVerified }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const [statusText, setStatusText] = useState("Looking for face...");
  const [capturing, setCapturing] = useState(false);
  const [showRetry, setShowRetry] = useState(false);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const verifyFrame = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
      setStatusText("Camera frame not ready. Please retry.");
      setShowRetry(true);
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg");

    setCapturing(true);
    setStatusText("Verifying identity...");

    try {
      const data = await apiRequest("/employee/face/verify", {
        method: "POST",
        body: { image },
      });
      if (data.success) {
        setStatusText("Verified");
        stopCamera();
        timerRef.current = setTimeout(() => {
          onVerified(data.face_verification_token);
        }, 600);
      } else {
        setCapturing(false);
        setStatusText(data.message || "Face verification failed.");
        setShowRetry(true);
      }
    } catch (err) {
      setCapturing(false);
      setStatusText(err.message || "Verification failed. Please retry.");
      setShowRetry(true);
    }
  }, [onVerified, stopCamera]);

  const scheduleCapture = useCallback(() => {
    const pollReady = () => {
      const video = videoRef.current;
      if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        timerRef.current = setTimeout(verifyFrame, 700);
      } else {
        timerRef.current = setTimeout(pollReady, 200);
      }
    };
    pollReady();
  }, [verifyFrame]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return undefined;
    }

    let cancelled = false;
    setCapturing(false);
    setShowRetry(false);
    setStatusText("Looking for face...");

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        scheduleCapture();
      } catch {
        setStatusText("Unable to access camera.");
        setShowRetry(true);
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, scheduleCapture, stopCamera]);

  if (!open) return null;

  const handleRetry = () => {
    setShowRetry(false);
    setCapturing(false);
    setStatusText("Looking for face...");
    scheduleCapture();
  };

  return (
    <div className="modal-overlay active" style={{ zIndex: 9999 }}>
      <div className="modal-content" style={{ maxWidth: "560px" }}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">Biometric Face Verification</h3>
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: "2px" }}>
              Position your face centered inside the frame
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            &times;
          </button>
        </div>

        <div className="modal-body" style={{ textAlign: "center" }}>
          <div
            className="scanner-viewport"
            style={{
              display: capturing ? "none" : "block",
              width: "100%",
              marginBottom: "1rem",
            }}
          >
            <video ref={videoRef} autoPlay playsInline />
            <div className="scanner-brackets" />
          </div>
          <canvas ref={canvasRef} style={{ display: "none" }} />

          <div style={{ marginTop: "0.5rem", fontWeight: 600 }}>
            {capturing ? (
              <div className="loading-state" style={{ padding: "2rem 1rem" }}>
                <div className="loading-spinner" />
                <span>{statusText}</span>
              </div>
            ) : (
              <span className={`badge ${showRetry ? "badge-danger" : "badge-info"}`} style={{ fontSize: "0.85rem", padding: "0.4rem 0.9rem" }}>
                {statusText}
              </span>
            )}
          </div>
        </div>

        <div className="modal-footer">
          {showRetry && (
            <button type="button" className="btn btn-primary" onClick={handleRetry}>
              Retry Scan
            </button>
          )}
          <button
            type="button"
            className="btn btn-danger-outline"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
