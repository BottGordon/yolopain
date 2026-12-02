from pathlib import Path
import urllib.request

from ultralytics import YOLO


WORKDIR = Path(__file__).resolve().parent
IMAGE_NAME = "bus.jpg"
MODEL_NAME = "yolo26n.pt"


def ensure_sample_image() -> Path:
    image_path = WORKDIR / IMAGE_NAME
    if not image_path.exists():
        url = "https://ultralytics.com/images/bus.jpg"
        urllib.request.urlretrieve(url, image_path)
    return image_path


def main() -> None:
    image_path = ensure_sample_image()
    model = YOLO(MODEL_NAME)
    results = model(str(image_path), imgsz=640, conf=0.25, verbose=False)

    detections = results[0].boxes
    print(f"Model: {MODEL_NAME}")
    print(f"Image: {image_path.name}")
    print(f"Detections: {len(detections)}")

    if len(detections):
        class_names = model.names
        labels = [class_names[int(cls)] for cls in detections.cls.tolist()]
        print("Detected classes:", labels)

    output_path = WORKDIR / "yolov26_result.jpg"
    annotated = results[0].plot()
    # Ensure the plotted image is written to disk in a portable format
    from PIL import Image
    Image.fromarray(annotated[..., ::-1]).save(output_path)
    print(f"Saved annotated output to: {output_path}")


if __name__ == "__main__":
    main()
