"""Matched full-frame and crop predictions for a recorded reference video."""
from pathlib import Path
import argparse,json
from .model_adapter import YoloHandAdapter
def main():
    import cv2
    p=argparse.ArgumentParser();p.add_argument('--video',required=True);p.add_argument('--weights',required=True);p.add_argument('--out',required=True);p.add_argument('--device',default='cpu');a=p.parse_args()
    model=YoloHandAdapter(a.weights,a.device);video=cv2.VideoCapture(a.video)
    if not video.isOpened():raise SystemExit('Could not open video.')
    fps=video.get(cv2.CAP_PROP_FPS)
    if fps<=0:raise SystemExit('Video requires a valid frame rate.')
    frames=[];size=None
    try:
        while True:
            ok,image=video.read()
            if not ok:break
            size={'width':image.shape[1],'height':image.shape[0]};frames.append({'frameId':len(frames),'timestampMs':len(frames)*1000/fps,**model.infer(image,roi=True)})
    finally:video.release()
    if not frames:raise SystemExit('No frames decoded.')
    Path(a.out).write_text(json.dumps({'metadata':{'schema':'hoverline.detector-sequence.v1','detector':model.metadata,'video':Path(a.video).name,'frameSize':size,'fps':fps},'frames':frames}));print(f'Saved {len(frames)} frames.')
if __name__=='__main__':main()
