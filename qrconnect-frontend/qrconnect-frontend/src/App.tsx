import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";

type Session = {
  sessionId: string;
  ownerToken: string;
  qrPayload: string;
  sessionExpiresAt: string;
  qrTokenExpiresAt: string;
};

type Photo = {
  id: string;
  originalFilename: string;
  contentType: string;
  fileSize: number;
  uploadedAt: string;
};

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(date: string) {
  return new Date(date).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function PhotoCard({
  photo,
  sessionId,
  token,
}: {
  photo: Photo;
  sessionId: string;
  token: string;
}) {
  const [imageUrl, setImageUrl] = useState("");
  const [imageError, setImageError] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let objectUrl = "";
    const controller = new AbortController();

    const loadImage = async () => {
      try {
        const response = await fetch(
          `/api/sessions/${sessionId}/photos/${photo.id}/image`,
          {
            headers: { "X-Session-Token": token },
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error(`Image request failed: ${response.status}`);
        }

        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Could not load photo:", error);
          setImageError(true);
        }
      }
    };

    void loadImage();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sessionId, photo.id, token]);

  const downloadPhoto = async () => {
    setDownloading(true);

    try {
      const response = await fetch(
        `/api/sessions/${sessionId}/photos/${photo.id}/image`,
        {
          headers: { "X-Session-Token": token },
        },
      );

      if (!response.ok) {
        throw new Error("Could not download photo");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = photo.originalFilename || "photo";
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
      alert("Could not download this photo.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <article className="photo-card">
      <div className="photo-preview">
        {imageUrl ? (
          <img src={imageUrl} alt={photo.originalFilename} />
        ) : imageError ? (
          <div className="image-placeholder">
            <span>Image unavailable</span>
          </div>
        ) : (
          <div className="image-placeholder">
            <span className="image-spinner" />
          </div>
        )}
      </div>

      <div className="photo-card-info">
        <div className="photo-card-text">
          <strong title={photo.originalFilename}>
            {photo.originalFilename}
          </strong>
          <span>{formatBytes(photo.fileSize)}</span>
        </div>

        <button
          className="icon-button"
          onClick={downloadPhoto}
          disabled={!imageUrl || downloading}
          title="Download photo"
          aria-label="Download photo"
        >
          {downloading ? "..." : "↓"}
        </button>
      </div>
    </article>
  );
}

function PhotoGallery({
  photos,
  sessionId,
  token,
}: {
  photos: Photo[];
  sessionId: string;
  token: string;
}) {
  if (photos.length === 0) {
    return (
      <div className="empty-gallery">
        <div className="empty-gallery-icon">▧</div>
        <h3>Your gallery is waiting</h3>
        <p>
          Upload photos from your connected device and they will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="photo-gallery">
      {photos.map((photo) => (
        <PhotoCard
          key={photo.id}
          photo={photo}
          sessionId={sessionId}
          token={token}
        />
      ))}
    </div>
  );
}

function JoinDevice({
  sessionId,
  token,
}: {
  sessionId: string;
  token: string;
}) {
  const [connected, setConnected] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [uploadCount, setUploadCount] = useState(0);

  const joinedRef = useRef(false);

  const loadPhotos = useCallback(async () => {
    const response = await fetch(`/api/sessions/${sessionId}/photos`, {
      headers: { "X-Session-Token": token },
    });

    if (!response.ok) {
      throw new Error("Could not load photos");
    }

    const data: Photo[] = await response.json();
    setPhotos(data);
  }, [sessionId, token]);

  useEffect(() => {
    if (joinedRef.current) return;
    joinedRef.current = true;

    console.log("[QR CONNECT] Joining session:", sessionId);

    const join = async () => {
      try {
        const response = await fetch(`/api/sessions/${sessionId}/join`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ token }),
        });

        const responseText = await response.text();
        let data: any = {};

        try {
          data = responseText ? JSON.parse(responseText) : {};
        } catch {
          data = {};
        }

        console.log("[QR CONNECT] Join response:", response.status);

        if (!response.ok) {
          throw new Error(
            data.message || `Connection failed (${response.status})`,
          );
        }

        setConnected(true);

        try {
          await loadPhotos();
        } catch (photoError) {
          console.error("Initial photo loading failed:", photoError);
        }
      } catch (err) {
        console.error("[QR CONNECT] Join failed:", err);
        setError(err instanceof Error ? err.message : "Connection failed");
      }
    };

    void join();
  }, [sessionId, token, loadPhotos]);

  // Refresh the iPhone gallery automatically.
  useEffect(() => {
    if (!connected) return;

    const timer = window.setInterval(() => {
      void loadPhotos().catch((err) =>
        console.error("Photo refresh failed:", err),
      );
    }, 3000);

    return () => window.clearInterval(timer);
  }, [connected, loadPhotos]);

  const uploadPhotos = async (files: File[]) => {
    if (files.length === 0) return;

    setUploading(true);
    setError("");
    setSuccess("");
    setUploadCount(0);

    let completed = 0;

    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);

        const response = await fetch(`/api/sessions/${sessionId}/photos`, {
          method: "POST",
          headers: {
            "X-Session-Token": token,
          },
          body: formData,
        });

        const responseText = await response.text();
        let data: any = {};

        try {
          data = responseText ? JSON.parse(responseText) : {};
        } catch {
          data = {};
        }

        if (!response.ok) {
          throw new Error(data.message || `Upload failed (${response.status})`);
        }

        completed++;
        setUploadCount(completed);
      }

      await loadPhotos();
      setSuccess(
        `${completed} photo${completed > 1 ? "s" : ""} uploaded successfully!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");

      try {
        await loadPhotos();
      } catch {
        // Preserve the original upload error.
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <main className="mobile-page">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-icon">Q</span>
          <span>QR Connect</span>
        </a>

        <span className="connection-pill">
          <span className="online-dot" />
          {connected ? "Connected" : "Connecting"}
        </span>
      </header>

      <section className="mobile-content">
        <div className="mobile-welcome">
          <span className="eyebrow">YOUR PRIVATE SPACE</span>
          <h1>
            Share photos.
            <br />
            <span>Stay connected.</span>
          </h1>
          <p>
            Your iPhone is connected to your desktop. Select photos to share
            them instantly.
          </p>
        </div>

        <div className="device-card">
          <div className="device-icon">✓</div>
          <div>
            <strong>
              {connected ? "Desktop connected" : "Connecting to desktop..."}
            </strong>
            <span>
              {connected
                ? "Your sharing session is ready"
                : "Please wait while we establish your connection"}
            </span>
          </div>
          <span
            className={
              connected ? "status-indicator" : "status-indicator pending"
            }
          />
        </div>

        {connected && (
          <>
            <div className="upload-card">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">PHOTO SHARING</span>
                  <h2>Send your photos</h2>
                </div>
                <span className="upload-symbol">↑</span>
              </div>

              <p>Choose one or multiple photos from your iPhone.</p>

              <label className={`upload-button ${uploading ? "disabled" : ""}`}>
                {uploading ? "Uploading photos..." : "＋ Select photos"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic"
                  multiple
                  disabled={uploading}
                  onChange={(event) => {
                    const files = Array.from(event.target.files || []);
                    void uploadPhotos(files);
                    event.target.value = "";
                  }}
                />
              </label>

              {uploading && (
                <div className="upload-progress">
                  <span className="image-spinner" />
                  Uploaded {uploadCount} of your selected photos
                </div>
              )}

              {success && <div className="success-message">{success}</div>}

              {error && <div className="error-message">{error}</div>}
            </div>

            <section className="gallery-section">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">YOUR COLLECTION</span>
                  <h2>Shared photos</h2>
                </div>
                <span className="photo-count">{photos.length} photos</span>
              </div>

              <PhotoGallery
                photos={photos}
                sessionId={sessionId}
                token={token}
              />
            </section>
          </>
        )}

        {!connected && error && <div className="error-message">{error}</div>}
      </section>

      <footer className="mobile-footer">
        <span>QR Connect</span>
        <span>Private photo sharing</span>
      </footer>
    </main>
  );
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [desktopPhotos, setDesktopPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);

  const imageUrlRef = useRef<string | null>(null);

  const params = new URLSearchParams(window.location.search);
  const isJoinPage = window.location.pathname === "/join";
  const joinSessionId = params.get("session");
  const joinToken = params.get("token");

  useEffect(() => {
    if (!session) return;

    const updateCountdown = () => {
      const remaining = Math.max(
        0,
        Math.floor(
          (new Date(session.sessionExpiresAt).getTime() - Date.now()) / 1000,
        ),
      );

      setSecondsLeft(remaining);
    };

    updateCountdown();

    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  // Clean up QR image URLs.
  useEffect(() => {
    return () => {
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
      }
    };
  }, []);

  // Automatically refresh the desktop gallery.
  useEffect(() => {
    if (!session) {
      setDesktopPhotos([]);
      return;
    }

    let active = true;

    const loadDesktopPhotos = async () => {
      try {
        const response = await fetch(
          `/api/sessions/${session.sessionId}/photos`,
          {
            headers: {
              "X-Session-Token": session.ownerToken,
            },
          },
        );

        if (!response.ok) {
          throw new Error(`Gallery request failed (${response.status})`);
        }

        const data: Photo[] = await response.json();

        if (active) {
          setDesktopPhotos(data);
        }
      } catch (err) {
        console.error("[QR CONNECT] Desktop gallery refresh failed:", err);
      }
    };

    void loadDesktopPhotos();

    const timer = window.setInterval(() => {
      void loadDesktopPhotos();
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [session]);

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds,
    ).padStart(2, "0")}`;
  };

  const createSession = async () => {
    setLoading(true);
    setError("");
    setSession(null);
    setDesktopPhotos([]);
    setQrImage(null);

    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }

    try {
      const sessionResponse = await fetch("/api/sessions", {
        method: "POST",
      });

      if (!sessionResponse.ok) {
        throw new Error(`Session creation failed (${sessionResponse.status})`);
      }

      const sessionData: Session = await sessionResponse.json();

      const qrResponse = await fetch("/api/qr", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          payload: sessionData.qrPayload,
        }),
      });

      if (!qrResponse.ok) {
        throw new Error(`QR generation failed (${qrResponse.status})`);
      }

      const imageBlob = await qrResponse.blob();
      const imageUrl = URL.createObjectURL(imageBlob);

      imageUrlRef.current = imageUrl;

      setSession(sessionData);
      setQrImage(imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const copySessionId = async () => {
    if (!session) return;

    try {
      await navigator.clipboard.writeText(session.sessionId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy the session ID.");
    }
  };

  const sessionExpired = secondsLeft === 0 && session !== null;

  if (isJoinPage) {
    if (!joinSessionId || !joinToken) {
      return (
        <main className="mobile-page">
          <header className="topbar">
            <a className="brand" href="/">
              <span className="brand-icon">Q</span>
              <span>QR Connect</span>
            </a>
          </header>
          <div className="mobile-content">
            <div className="error-message">
              Invalid QR code. Please scan a fresh QR code from your desktop.
            </div>
          </div>
        </main>
      );
    }

    return <JoinDevice sessionId={joinSessionId} token={joinToken} />;
  }

  return (
    <main className="desktop-page">
      <header className="topbar desktop-topbar">
        <a className="brand" href="/">
          <span className="brand-icon">Q</span>
          <span>QR Connect</span>
        </a>

        <div className="topbar-right">
          <span className="secure-label">
            <span className="online-dot" />
            Private sharing
          </span>
          <span className="topbar-divider" />
          <span className="topbar-caption">No cables. No hassle.</span>
        </div>
      </header>

      <section className="dashboard">
        <div className="dashboard-heading">
          <div>
            <span className="eyebrow">YOUR PERSONAL SHARING SPACE</span>
            <h1>
              Your devices.
              <br />
              <span>One connection.</span>
            </h1>
            <p>Move photos between your desktop and iPhone, effortlessly.</p>
          </div>

          <div className="dashboard-trust">
            <div className="trust-icon">✦</div>
            <div>
              <strong>Private by design</strong>
              <span>Temporary sharing sessions</span>
            </div>
          </div>
        </div>

        <div className="dashboard-grid">
          <section className="connection-card">
            <div className="section-heading">
              <div>
                <span className="eyebrow">DEVICE CONNECTION</span>
                <h2>{session ? "Your session" : "Connect your iPhone"}</h2>
              </div>
              <span className="private-badge">PRIVATE</span>
            </div>

            <div className="qr-panel">
              {loading ? (
                <div className="qr-placeholder">
                  <span className="image-spinner" />
                  <strong>Preparing your connection...</strong>
                </div>
              ) : qrImage && !sessionExpired ? (
                <div className="qr-code-frame">
                  <img src={qrImage} alt="Scan to connect your iPhone" />
                </div>
              ) : (
                <div className="qr-placeholder">
                  <div className="qr-placeholder-icon">▦</div>
                  <strong>Your QR code appears here</strong>
                  <span>Create a session to get started</span>
                </div>
              )}
            </div>

            <div className="scan-instructions">
              <div className="scan-step">
                <span>1</span>
                <p>Open your iPhone camera</p>
              </div>
              <div className="scan-step">
                <span>2</span>
                <p>Scan the QR code</p>
              </div>
              <div className="scan-step">
                <span>3</span>
                <p>Start sharing photos</p>
              </div>
            </div>

            {session && (
              <div className="session-information">
                <div className="session-status">
                  <span
                    className={
                      sessionExpired
                        ? "status-indicator expired"
                        : "status-indicator"
                    }
                  />
                  {sessionExpired ? "Session expired" : "Session active"}
                </div>

                <div className="session-countdown">
                  <span>Time remaining</span>
                  <strong>{formatTime(secondsLeft)}</strong>
                </div>

                <div className="session-id-row">
                  <div>
                    <span>SESSION ID</span>
                    <code>{session.sessionId}</code>
                  </div>

                  <button className="copy-button" onClick={copySessionId}>
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            {error && <div className="error-message">{error}</div>}

            <button
              className="primary-button"
              onClick={createSession}
              disabled={loading}
            >
              {loading
                ? "Creating session..."
                : session
                  ? "Create new session"
                  : "Create session"}
              <span>→</span>
            </button>

            <p className="card-footnote">
              Sessions automatically expire after 30 minutes.
            </p>
          </section>

          <section className="gallery-panel">
            <div className="gallery-header">
              <div>
                <span className="eyebrow">YOUR COLLECTION</span>
                <h2>Shared photos</h2>
                <p>Photos uploaded from your connected devices appear here.</p>
              </div>

              <span className="photo-count">{desktopPhotos.length} photos</span>
            </div>

            {session && !sessionExpired ? (
              <PhotoGallery
                photos={desktopPhotos}
                sessionId={session.sessionId}
                token={session.ownerToken}
              />
            ) : (
              <div className="empty-gallery">
                <div className="empty-gallery-icon">▧</div>
                <h3>Your gallery starts here</h3>
                <p>
                  Create a session and scan the QR code with your iPhone to
                  start sharing.
                </p>
              </div>
            )}

            <div className="gallery-footer">
              <span className="gallery-live-dot" />
              Gallery refreshes automatically
            </div>
          </section>
        </div>

        <div className="bottom-features">
          <div>
            <span className="feature-icon">⌁</span>
            <div>
              <strong>Wireless sharing</strong>
              <span>No cables or apps to install</span>
            </div>
          </div>

          <div>
            <span className="feature-icon">◈</span>
            <div>
              <strong>Private sessions</strong>
              <span>Temporary connection access</span>
            </div>
          </div>

          <div>
            <span className="feature-icon">↗</span>
            <div>
              <strong>Easy transfers</strong>
              <span>Upload and download photos</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="desktop-footer">
        <span>QR Connect</span>
        <span>Simple. Private. Connected.</span>
      </footer>
    </main>
  );
}

export default App;
