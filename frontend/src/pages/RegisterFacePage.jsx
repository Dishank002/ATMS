import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function RegisterFacePage() {
  const { user, refreshAuth, showFlash } = useAuth();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraStarted, setCameraStarted] = useState(false);
  const [samples, setSamples] = useState([]);
  const [statusMessage, setStatusMessage] = useState("");
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (user?.face_registered) {
      showFlash("Face already registered.", "info");
      navigate("/employee/dashboard", { replace: true });
    }
  }, [user, navigate, showFlash]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraStarted(true);
      setStatusMessage("Camera started successfully.");
    } catch {
      setStatusMessage("Unable to access webcam.");
    }
  };

  const captureSample = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
      setStatusMessage("Camera is still initializing. Please wait a moment.");
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = canvas.toDataURL("image/jpeg");

    const nextSamples = [...samples, imageData];
    setSamples(nextSamples);
    setStatusMessage(`Sample ${nextSamples.length} captured.`);

    if (nextSamples.length === 3) {
      setProcessing(true);
      setStatusMessage("Processing face registration...");
      try {
        const res = await apiRequest("/employee/face/register", {
          method: "POST",
          body: { images: nextSamples },
        });
        setStatusMessage(res.message || "Face registered successfully.");
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        await refreshAuth();
        setTimeout(() => navigate("/employee/dashboard"), 1200);
      } catch (err) {
        setStatusMessage(`${err.message || "Registration failed."} Please capture 3 samples again.`);
        setSamples([]);
        setProcessing(false);
      }
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Biometric Security</span>
          <h1 className="page-title">Biometric Face Registration</h1>
          <p className="page-subtitle">Enroll your face profile for secure Punch In &amp; Punch Out verification.</p>
        </div>
      </div>

      <div className="card scanner-card">
        <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "0.4rem" }}>Capture 3 Verification Samples</h3>
        <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "1.35rem" }}>
          Ensure good lighting and keep your face centered inside the frame.
        </p>

        <div className="sample-step-pills">
          {[1, 2, 3].map((step) => {
            const done = samples.length >= step;
            const active = samples.length === step - 1 && cameraStarted;
            return (
              <span key={step} className={`sample-pill ${done ? "done" : active ? "active" : ""}`}>
                {done ? `✓ Sample ${step}` : `Sample ${step}`}
              </span>
            );
          })}
        </div>

        <div className="scanner-viewport">
          <video ref={videoRef} autoPlay playsInline />
          <div className="scanner-brackets" />
        </div>

        <canvas ref={canvasRef} style={{ display: "none" }} />

        <div style={{ display: "flex", gap: "0.85rem", justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={startCamera}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M23 7l-7 5 7 5V7z" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
            </svg>
            <span>{cameraStarted ? "Restart Camera" : "Start Camera"}</span>
          </button>
          <button
            type="button"
            className="btn btn-success"
            disabled={!cameraStarted || processing}
            onClick={captureSample}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>{processing ? "Processing..." : "Capture Sample"}</span>
          </button>
        </div>

        {statusMessage && (
          <div style={{ marginTop: "1.25rem" }}>
            <span className="badge badge-info" style={{ fontSize: "0.85rem", padding: "0.45rem 1rem" }}>
              {statusMessage}
            </span>
          </div>
        )}
      </div>
    </>
  );
}
