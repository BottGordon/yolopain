"""Standard fine-tuning recipe. No custom ProgLoss or STAL modification."""
import argparse,json
from pathlib import Path
def main():
    p=argparse.ArgumentParser();p.add_argument('--data',required=True);p.add_argument('--model',default='yolo26n-pose.pt');p.add_argument('--epochs',type=int,default=300);p.add_argument('--batch',type=int,default=4);p.add_argument('--device',default='cpu');p.add_argument('--name',default='hand_baseline');p.add_argument('--resume');a=p.parse_args()
    from audit_dataset import audit
    report=audit(a.data)
    if not report['readyForPoseTraining']:raise SystemExit(json.dumps(report,indent=2))
    from ultralytics import YOLO
    if a.resume:
        if not Path(a.resume).is_file():raise SystemExit('Resume checkpoint does not exist.')
        YOLO(a.resume).train(resume=True,device=a.device)
    else:YOLO(a.model).train(data=str(Path(a.data).resolve()),epochs=a.epochs,batch=a.batch,imgsz=640,device=a.device,optimizer='AdamW',lr0=.001,cos_lr=True,patience=30,seed=42,deterministic=True,project='runs/hoverline',name=a.name,exist_ok=False,fliplr=.5,flipud=0,cache=False)
if __name__=='__main__':main()
