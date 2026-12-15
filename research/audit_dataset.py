"""Read-only audit. Usage: python research/audit_dataset.py path/to/data.yaml"""
from pathlib import Path
import json,math,hashlib,argparse
import yaml

def _dataset_root(data_file,cfg):
    configured=Path(cfg.get('path') or data_file.parent)
    if configured.is_absolute():return configured
    candidates=[Path.cwd()/configured,data_file.parent/configured]
    split_paths=[]
    for split in ['train','val','test']:
        value=cfg.get(split)
        if value is not None:split_paths.extend(value if isinstance(value,list) else [value])
    def existing_count(root):
        return sum((Path(item) if Path(item).is_absolute() else root/Path(item)).exists() for item in split_paths)
    return max(candidates,key=existing_count)

def audit(path):
    path=Path(path).resolve();cfg=yaml.safe_load(path.read_text());root=_dataset_root(path,cfg)
    errors=[];warnings=[];stats={};hashes={};nc=len(cfg.get('names',{}))
    if cfg.get('kpt_shape')!=[21,3]:errors.append('Expected kpt_shape: [21, 3]. Detection boxes and COCO body labels are incompatible.')
    if not nc:errors.append('Class names are missing.')
    if cfg.get('flip_idx') is not None and cfg['flip_idx']!=list(range(21)):errors.append('For this wrist + four-points-per-finger order, horizontal flip_idx must preserve anatomical landmark indices: [0, 1, ..., 20].')
    for split in ['train','val','test']:
        if split not in cfg:warnings.append(f'{split}: not configured.');continue
        images=[]
        for item in cfg[split] if isinstance(cfg[split],list) else [cfg[split]]:
            p=Path(item);p=p if p.is_absolute() else root/p
            if p.is_dir():images.extend(f for f in p.rglob('*') if f.suffix.lower() in ['.jpg','.png','.jpeg','.webp','.bmp'])
            elif p.is_file() and p.suffix=='.txt':images.extend(Path(line) if Path(line).is_absolute() else root/line for line in p.read_text().splitlines() if line.strip())
            else:errors.append(f'{split}: missing path {p}')
        counts={'images':len(images),'instances':0,'missing_labels':0}
        if not images:errors.append(f'{split}: no images found.')
        for image in images:
            if not image.is_file():errors.append(f'Missing image {image}');continue
            key=hashlib.sha256(image.read_bytes()).hexdigest()
            if key in hashes and hashes[key][0]!=split:errors.append(f'Exact image leakage: {hashes[key][1]} and {image}')
            hashes[key]=(split,str(image));parts=list(image.parts)
            if 'images' not in parts:errors.append(f'Cannot infer labels directory for {image}');continue
            parts[len(parts)-1-parts[::-1].index('images')]='labels';label=Path(*parts).with_suffix('.txt')
            if not label.is_file():counts['missing_labels']+=1;continue
            for n,line in enumerate(label.read_text().splitlines(),1):
                if not line.strip():continue
                try:
                    v=[float(x) for x in line.split()]
                    if len(v)!=68:raise ValueError(f'expected 68 values, got {len(v)}')
                    if not all(math.isfinite(x) for x in v):raise ValueError('NaN or infinity')
                    if not v[0].is_integer() or not 0<=int(v[0])<nc:raise ValueError('invalid class ID')
                    if not all(0<=x<=1 for x in v[1:5]) or v[3]<=0 or v[4]<=0:raise ValueError('invalid box')
                    for i in range(5,68,3):
                        x,y,visibility=v[i:i+3]
                        if visibility not in (0,1,2):raise ValueError('visibility must be 0, 1 or 2')
                        if visibility and not(0<=x<=1 and 0<=y<=1):raise ValueError('visible point outside image')
                    counts['instances']+=1
                except ValueError as exc:errors.append(f'{label}:{n}: {exc}')
        stats[split]=counts
        if counts['missing_labels']:warnings.append(f'{split}: check that unlabeled images are intentional negatives.')
    warnings.append('Exact hashes cannot detect adjacent near-duplicate video frames. Split by participant/session before extraction and augmentation.')
    return {'readyForPoseTraining':not errors,'dataset':str(path),'splits':stats,'errors':errors,'warnings':warnings}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('data');a=p.parse_args();r=audit(a.data);print(json.dumps(r,indent=2));raise SystemExit(0 if r['readyForPoseTraining'] else 1)
