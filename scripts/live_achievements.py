"""Conservative individual achievement challenger from game-specific box scores.
No career records or projections inferred. Feed adapter must establish game identity
and a fresh observation; minutes alone do not prove a player is currently on court.
"""
import math
def detect(players, game_id, period, remaining, age_seconds):
    if not isinstance(age_seconds,(int,float)) or not math.isfinite(age_seconds) or not 0<=age_seconds<=45:return []
    if not isinstance(period,int) or period<1 or not isinstance(remaining,(int,float)) or not 0<remaining<=(300 if period>4 else 720):return []
    results=[]
    for p in players:
        if p.get("game_id")!=game_id or p.get("on_court") is not True:continue
        name=p.get("name")
        if not isinstance(name,str) or not name.strip():continue
        vals=[p.get(k) for k in ("pts","reb","ast","stl","blk","fg3m")]
        if not all(type(v) is int and v>=0 for v in vals):continue
        pts,reb,ast,stl,blk,threes=vals
        if threes*3>pts:continue
        stats=[pts,reb,ast,stl,blk]
        reasons=[]; floor=0
        if pts>=60:floor=96;reasons.append(f"{name}: {pts} points")
        elif pts>=50:floor=90;reasons.append(f"{name}: {pts} points")
        elif pts>=45 and period>=3:floor=80;reasons.append(f"{name}: {pts} points, approaching 50")
        if threes>=10:floor=max(floor,90);reasons.append(f"{name}: {threes} made threes")
        elif threes>=8 and period>=3:floor=max(floor,80);reasons.append(f"{name}: {threes} made threes")
        doubles=sum(v>=10 for v in stats)
        if doubles>=4:floor=max(floor,98);reasons.append(f"{name}: at least four double-digit categories")
        elif doubles==3 and pts>=30:floor=max(floor,84);reasons.append(f"{name}: {pts}-point triple-double")
        elif doubles>=3:floor=max(floor,72);reasons.append(f"{name}: triple-double")
        elif doubles==2 and sorted(stats,reverse=True)[2]>=8 and period>=3:
            floor=max(floor,65);reasons.append(f"{name}: within two of a third double-digit category")
        if reasons:results.append({"name":name,"floor":floor,"reasons":reasons})
    return sorted(results,key=lambda r:(-r["floor"],r["name"]))

if __name__=="__main__":
    import unittest
    def player(**kw):
        p=dict(game_id=1,on_court=True,name="Example Player",pts=50,reb=5,ast=5,stl=0,blk=0,fg3m=5);p.update(kw);return p
    class Test(unittest.TestCase):
        def test_milestones(self):
            self.assertEqual(detect([player()],1,4,300,10)[0]["floor"],90)
            self.assertEqual(detect([player(pts=60)],1,4,300,10)[0]["floor"],96)
            self.assertEqual(detect([player(pts=30,reb=10,ast=10)],1,4,300,10)[0]["floor"],84)
        def test_reject(self):
            for p in (player(game_id=2),player(on_court=False),player(on_court=None),player(pts=5,fg3m=10),player(reb=None)):
                self.assertEqual(detect([p],1,4,300,10),[])
            self.assertEqual(detect([player()],1,4,300,46),[])
            self.assertEqual(detect([player()],1,4,0,10),[])
    unittest.main()
