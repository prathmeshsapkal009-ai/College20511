import React, { useEffect, useRef, useState } from "react";

const types = ["image/jpeg", "image/png", "image/webp"];

export default function PhotoPicker({ onSelect, maxBytes = 5_000_000, disabled = false }: {
  onSelect: (file: File, thumbnail: string) => void;
  maxBytes?: number;
  disabled?: boolean;
}) {
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [camera, setCamera] = useState(false);
  const [starting, setStarting] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const phoneCapture = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const active = useRef(true);
  const selectionVersion = useRef(0);
  const cameraStarting = useRef(false);
  const stopCamera = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setCamera(false);
  };
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
    };
  }, []);
  useEffect(() => {
    if (camera && video.current && stream.current) video.current.srcObject = stream.current;
  }, [camera]);

  function select(file: File | undefined) {
    setError("");
    if (!file) return;
    const version = ++selectionVersion.current;
    if (!types.includes(file.type) || file.size > maxBytes || !file.size) {
      setError(`Choose a JPEG, PNG or WebP image up to ${maxBytes / 1_000_000} MB. The previous image, if any, is still selected.`);
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 500 / image.width, 500 / image.height);
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        URL.revokeObjectURL(url);
        if (active.current && version === selectionVersion.current) setError("Could not prepare this image. Try another image.");
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const thumbnail = canvas.toDataURL("image/jpeg", 0.7);
      URL.revokeObjectURL(url);
      if (active.current && version === selectionVersion.current) {
        setPreview(thumbnail);
        onSelect(file, thumbnail);
        if (stream.current) stopCamera();
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      if (active.current && version === selectionVersion.current) setError("Could not read the image. Try another file.");
    };
    image.src = url;
  }

  async function startCamera() {
    if (disabled || cameraStarting.current || stream.current) return;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Live camera access is unavailable here. Use localhost or HTTPS, or choose a photo from your device.");
      return;
    }
    cameraStarting.current = true;
    setStarting(true);
    try {
      const captured = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (!active.current) {
        captured.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = captured;
      setCamera(true);
    } catch {
      if (active.current) setError("Camera access was denied or unavailable. Allow camera access in your browser, or choose a photo.");
    } finally {
      cameraStarting.current = false;
      if (active.current) setStarting(false);
    }
  }
  function takePhoto() {
    if (!video.current?.videoWidth || !video.current.videoHeight) {
      setError("Camera is still starting. Please try again.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.current.videoWidth;
    canvas.height = video.current.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) return setError("Unable to capture the camera image.");
    context.drawImage(video.current, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return setError("Unable to capture the camera image.");
      select(new File([blob], "part-photo.jpg", { type: "image/jpeg" }));
      stopCamera();
    }, "image/jpeg", 0.9);
  }
  return <div className="photo-picker">
    <label>Choose image from device
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={(event) => { select(event.target.files?.[0]); event.target.value = ""; }} />
    </label>
    <small>JPEG (.jpg), PNG or WebP, up to {maxBytes / 1_000_000} MB. Use a clear, well-lit image.</small>
    <input
      ref={phoneCapture}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      capture="environment"
      hidden
      disabled={disabled}
      aria-label="Take a photo with your phone camera"
      onChange={(event) => { select(event.target.files?.[0]); event.target.value = ""; }}
    />
    {!camera && <div className="wrap">
      <button type="button" onClick={startCamera} disabled={disabled || starting}>{starting ? "Opening camera…" : "Use laptop webcam / live camera"}</button>
      <button type="button" disabled={disabled || starting} onClick={() => phoneCapture.current?.click()}>Take photo on phone</button>
    </div>}
    {!camera && <small>For the phone option, open this page on your phone. The browser may offer its camera or photo picker.</small>}
    {camera && <div className="camera-capture">
      <video ref={video} autoPlay playsInline muted aria-label="Camera preview" />
      <div className="wrap"><button type="button" disabled={disabled} onClick={takePhoto}>Take photo</button><button type="button" onClick={stopCamera}>Cancel camera</button></div>
    </div>}
    {preview && <img className="photo-preview" src={preview} alt="Selected part" />}
    {error && <p role="alert">{error}</p>}
  </div>;
}
