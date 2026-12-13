"""Offline request-envelope arithmetic for proposed GOAT profile."""
def demand(hours,games,plays=False):
    seconds=hours*3600
    return seconds//5+seconds//10+(games*seconds//10 if plays else 0)+160
if __name__=="__main__":
    for h in (6,10,16):
        for games in (1,5,15):
            base=demand(h,games)
            expanded=demand(h,games,True)
            print(f"{h}h, {games} active games: scores+box={base}; with per-game plays={expanded}")
            assert base<30000
    assert demand(16,15,True)>30000
    print("PASS: core GOAT request envelope; per-game plays needs separate pacing")
