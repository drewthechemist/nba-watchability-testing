"""Research-only, event-causal exposure reconstruction for legacy NBA archives.
Lineups are post-event states; credit elapsed time to the PREVIOUS state.
Foul events and free-throw events are explicitly proxies, not official box-score counts.
"""
import collections, re

def player_id(value):
    m=re.fullmatch(r"(\d+) (.+)",value or "")
    if not m or int(m[1])<=0: raise ValueError("invalid player identity")
    return int(m[1])

def lineup(value):
    ids=[player_id(v.strip()) for v in (value or "").split(",")]
    if len(ids)!=5 or len(set(ids))!=5: raise ValueError("invalid lineup")
    return frozenset(ids)

class Exposure:
    def __init__(self):
        self.last=None
        self.period=None
        self.home=self.away=frozenset()
        self.seconds=collections.Counter()
        self.fga=collections.Counter()
        self.ft_events=collections.Counter()
        self.foul_events=collections.Counter()
        self.team={}
        self.last_event=-float("inf")

    def push(self,row):
        t=float(row["secs_game"]); p=int(row["period"]); ev=float(row["number_event"])
        kind=int(row["msg_type"])
        h,a=lineup(row["lineup_home"]),lineup(row["lineup_away"])
        if h&a or p<1 or not 0<=t<=48*60+max(0,p-4)*300 or ev<=self.last_event:
            raise ValueError("invalid event chronology or lineup")
        start=(p-1)*720 if p<=4 else 2880+(p-5)*300
        end=start+(720 if p<=4 else 300)
        if not start<=t<=end: raise ValueError("clock outside period")
        if self.last is None:
            if p!=1 or t!=0 or kind!=12: raise ValueError("missing opening lineup")
        else:
            if t<self.last or p<self.period or p>self.period+1: raise ValueError("clock reversal")
            if p!=self.period:
                if t!=start or self.last!=start or kind!=12: raise ValueError("missing period boundary")
            elif kind==8:
                outgoing=player_id(row["player1_name"]); incoming=player_id(row["player2_name"])
                if not ((self.home-h=={outgoing} and h-self.home=={incoming} and a==self.away) or (self.away-a=={outgoing} and a-self.away=={incoming} and h==self.home)):
                    raise ValueError("substitution mismatch")
            elif h!=self.home or a!=self.away:
                raise ValueError("unexplained lineup change")
            for pid in self.home|self.away: self.seconds[pid]+=t-self.last
        for side,ids in (("home",h),("away",a)):
            for pid in ids:
                if pid in self.team and self.team[pid]!=side: raise ValueError("player switched team")
                self.team[pid]=side
        if kind in (1,2,3):
            pid=player_id(row["player1_name"])
            if pid not in h|a: raise ValueError("shot by absent player")
            if kind in (1,2): self.fga[pid]+=1
            else: self.ft_events[pid]+=1
        elif kind==6 and row.get("player1_name"):
            pid=player_id(row["player1_name"])
            self.foul_events[pid]+=1
        self.home,self.away=h,a
        self.last,self.period,self.last_event=t,p,ev
        if abs(sum(self.seconds.values())-10*t)>1e-6: raise ValueError("exposure conservation failure")

    def snapshot(self,pid):
        return {"seconds_played":self.seconds[pid],"on_court":pid in self.home|self.away,
                "fga":self.fga[pid],"ft_events":self.ft_events[pid],"foul_events":self.foul_events[pid]}
