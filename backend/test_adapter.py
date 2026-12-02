import unittest
from .model_adapter import crop_box,remap_point,merge_fingers
class GeometryTests(unittest.TestCase):
    def test_crop_clamps(self):
        for b in [(.01,.01,.2,.1),(.99,.99,.2,.1),(.5,.5,2,2)]:
            x,y,w,h=crop_box(b,640,480);self.assertGreaterEqual(x,0);self.assertGreaterEqual(y,0);self.assertLessEqual(x+w,640);self.assertLessEqual(y+h,480)
    def test_remapping(self):
        p=remap_point({'x':.5,'y':.25,'confidence':.8},(100,50,200,200),(800,400));self.assertEqual((p['x'],p['y'],p['confidence']),(.25,.25,.8))
    def test_confidence_merge_preserves_palm(self):
        a={'points':[{'x':.4,'y':.4,'confidence':.6} for _ in range(21)]};b={'points':[{'x':.7,'y':.7,'confidence':.9} for _ in range(21)]};b['points'][8]['confidence']=.2
        r=merge_fingers(a,b)
        for i in [0,5,9,13,17,8]:self.assertEqual(r['points'][i]['x'],.4)
        self.assertEqual(r['points'][4]['x'],.7);self.assertEqual(a['points'][4]['x'],.4)
if __name__=='__main__':unittest.main()
