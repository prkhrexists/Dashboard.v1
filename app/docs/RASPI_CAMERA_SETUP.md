# Raspberry Pi Camera Setup — AEGIS GCS

Stream the Pi camera from the drone to the AEGIS dashboard via MJPEG.

---

## 1. Install Dependencies on the Pi

```bash
sudo apt update
sudo apt install python3-picamera2 python3-flask -y
pip3 install flask
```

## 2. Create the Camera Stream Server

Save to `/home/pi/camera_stream.py`:

```python
"""
AEGIS GCS — Raspberry Pi Camera Stream Server
Serves MJPEG stream at /stream and single-frame JPEG at /snapshot.
"""
from picamera2 import Picamera2
from flask import Flask, Response
import io, threading, time

app = Flask(__name__)
camera = Picamera2()
camera.configure(camera.create_video_configuration(
    main={"size": (1280, 720), "format": "RGB888"}))
camera.start()

output_frame = None
lock = threading.Lock()


def capture_loop():
    global output_frame
    while True:
        buf = io.BytesIO()
        camera.capture_file(buf, format='jpeg')
        buf.seek(0)
        with lock:
            output_frame = buf.read()
        time.sleep(0.1)  # ~10 fps


threading.Thread(target=capture_loop, daemon=True).start()


def gen_frames():
    while True:
        with lock:
            frame = output_frame
        if frame:
            yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n'
                   + frame + b'\r\n')
        time.sleep(0.05)


@app.route('/stream')
def stream():
    """MJPEG stream endpoint — connect from the dashboard proxy."""
    return Response(gen_frames(),
                    mimetype='multipart/x-mixed-replace; boundary=frame')


@app.route('/snapshot')
def snapshot():
    """Single JPEG frame — used by the auto-capture system."""
    with lock:
        return Response(output_frame, mimetype='image/jpeg')


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001)
```

## 3. Run the Server

```bash
python3 /home/pi/camera_stream.py
```

## 4. Verify

| Endpoint   | URL                               | Description          |
|------------|-----------------------------------|----------------------|
| Stream     | `http://{PI_IP}:5001/stream`      | Live MJPEG feed      |
| Snapshot   | `http://{PI_IP}:5001/snapshot`    | Single JPEG frame    |

Open `http://{PI_IP}:5001/stream` in a browser — you should see a live feed.

## 5. Dashboard Configuration

Set the Pi camera URL in the project `.env` file:

```env
PI_CAMERA_URL=http://192.168.1.100:5001
```

The AEGIS backend (`app/main.py`) proxies the stream through:
- `GET /api/video-feed` — proxied MJPEG stream
- `GET /api/snapshot` — proxied single frame
- `GET /api/camera-status` — connectivity check

## 6. Auto-Start (Optional)

Create a systemd service for automatic startup:

```bash
sudo tee /etc/systemd/system/aegis-camera.service << 'EOF'
[Unit]
Description=AEGIS Camera Stream
After=network.target

[Service]
ExecStart=/usr/bin/python3 /home/pi/camera_stream.py
Restart=always
User=pi

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl enable aegis-camera
sudo systemctl start aegis-camera
```
