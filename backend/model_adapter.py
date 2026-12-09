"""Requires a real, local 21-landmark hand checkpoint. No model substitution."""
from pathlib import Path
from hashlib import sha256
from time import perf_counter
PALM={0,5,9,13,17}

def crop_box(box,width,height,padding=.3):
    cx,cy,bw,bh=box
    side=max(1,min(round(max(bw*width,bh*height)*(1+2*padding)),width,height))
    return round(max(0,min(width-side,cx*width-side/2))),round(max(0,min(height-side,cy*height-side/2))),side,side

def remap_point(p,crop,size):
    x,y,w,h=crop;fw,fh=size
    return {**p,'x':(x+p['x']*w)/fw,'y':(y+p['y']*h)/fh}

def merge_fingers(base,candidate):
    return {**base,'source':'ultralytics-roi','points':[
        new.copy() if i not in PALM and new.get('confidence',0)>old.get('confidence',0) else old.copy()
        for i,(old,new) in enumerate(zip(base['points'],candidate['points']))]}

class YoloHandAdapter:
    def __init__(self,weights,device='cpu'):
        from ultralytics import YOLO,__version__
        path=Path(weights).expanduser().resolve()
        self.weights_path=path
        if not path.is_file():raise FileNotFoundError('Set HOVERLINE_WEIGHTS to your existing hand-trained checkpoint.')
        self.model=YOLO(str(path));shape=self.model.model.yaml.get('kpt_shape',[])
        if self.model.task!='pose' or not shape or shape[0]!=21:
            raise ValueError('A hand-trained 21-point pose model is required. Stock COCO pose has 17 BODY landmarks.')
        self.device=device
        self.metadata={'backend':'Ultralytics hand checkpoint','checkpoint':path.name,'modelSha256':sha256(path.read_bytes()).hexdigest(),
          'ultralyticsVersion':__version__,'keypoints':21,'device':device,'architectureConfig':self.model.model.yaml.get('yaml_file','unknown'),
          'warning':'Verify YOLO26 provenance against your original training configuration; landmark count alone is insufficient.'}
    def predict(self,image):
        r=self.model.predict(image,imgsz=640,conf=.25,max_det=2,device=self.device,verbose=False)[0]
        if r.keypoints is None or r.boxes is None:return []
        if r.keypoints.conf is None:raise ValueError('Landmark confidences are required.')
        height,width=image.shape[:2]
        return [{'source':'ultralytics','confidence':float(score),'box':[float(v) for v in box],
                 'points':[{'x':float(p[0]/width),'y':float(p[1]/height),'confidence':float(c)} for p,c in zip(points,kconf)]}
                for points,kconf,box,score in zip(r.keypoints.xy.cpu().numpy(),r.keypoints.conf.cpu().numpy(),r.boxes.xywhn.cpu().numpy(),r.boxes.conf.cpu().numpy())]
    def infer(self,image,roi=False):
        import cv2
        from math import hypot
        start=perf_counter();raw=self.predict(image);full_ms=(perf_counter()-start)*1000
        height,width=image.shape[:2];enhanced=[];crops=[]
        def center(h):return tuple(sum(h['points'][i][key] for i in PALM)/5 for key in ['x','y'])
        for hand in raw:
            refined=hand
            if roi and hand['box'][2]*hand['box'][3]<=.08:
                crop=crop_box(hand['box'],width,height);x,y,w,h=crop
                candidates=self.predict(cv2.resize(image[y:y+h,x:x+w],(640,640)))
                for candidate in candidates:candidate['points']=[remap_point(p,crop,(width,height)) for p in candidate['points']]
                target=center(hand);candidates.sort(key=lambda h:hypot(center(h)[0]-target[0],center(h)[1]-target[1]))
                if candidates and hypot(center(candidates[0])[0]-target[0],center(candidates[0])[1]-target[1])<.12:refined=merge_fingers(hand,candidates[0])
                crops.append({'x':x,'y':y,'width':w,'height':h})
            enhanced.append(refined)
        return {'raw':raw,'enhanced':enhanced,'crops':crops,'fullFrameMs':full_ms,'detectorMs':(perf_counter()-start)*1000,'backend':self.metadata['backend']}


class VanillaYoloAdapter:
    def __init__(self, weights, device='cpu'):
        from ultralytics import YOLO, __version__
        path = Path(weights).expanduser().resolve()
        if not path.is_file():
            raise FileNotFoundError(f'Vanilla YOLOv26 checkpoint was not found: {path}')
        self.model = YOLO(str(path))
        shape = self.model.model.yaml.get('kpt_shape', [])
        if self.model.task != 'pose' or not shape or shape[0] != 17:
            raise ValueError('The comparison model must be generic YOLOv26-Pose with 17 COCO body keypoints.')
        self.device = device
        self.metadata = {
            'backend': 'Plain YOLOv26-Pose (COCO)',
            'checkpoint': path.name,
            'modelSha256': sha256(path.read_bytes()).hexdigest(),
            'ultralyticsVersion': __version__,
            'keypoints': 17,
            'device': device,
        }

    def infer(self, image):
        result = self.model.predict(
            image,
            imgsz=640,
            conf=0.25,
            device=self.device,
            verbose=False,
        )[0]
        height, width = image.shape[:2]
        persons = []
        boxes = result.boxes.xywhn.cpu().numpy()
        pose_xy = result.keypoints.xy.cpu().numpy() if result.keypoints is not None else []
        pose_conf = (
            result.keypoints.conf.cpu().numpy()
            if result.keypoints is not None and result.keypoints.conf is not None
            else []
        )
        for index, (box, confidence, class_id) in enumerate(zip(
            boxes,
            result.boxes.conf.cpu().numpy(),
            result.boxes.cls.cpu().numpy(),
        )):
            points = []
            if index < len(pose_xy):
                confidences = pose_conf[index] if index < len(pose_conf) else [1.0] * len(pose_xy[index])
                points = [
                    {
                        'x': float(point[0] / width),
                        'y': float(point[1] / height),
                        'confidence': float(point_confidence),
                    }
                    for point, point_confidence in zip(pose_xy[index], confidences)
                ]
            persons.append({
                'box': [float(value) for value in box],
                'confidence': float(confidence),
                'classId': int(class_id),
                'className': result.names[int(class_id)],
                'points': points,
            })
        return {
            'persons': persons,
            'backend': self.metadata['backend'],
            'checkpoint': self.metadata['checkpoint'],
        }
