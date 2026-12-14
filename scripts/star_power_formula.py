"""Versioned production scoring primitives. Legacy is the default until explicit promotion."""
import math
LEGACY="v0.4"
PREMIUM="v0.4-star-v2"
SCALE=1.5673282791386365
KNEE=90
def contribution(value,model=LEGACY):
    if not math.isfinite(value):raise ValueError("Invalid production")
    if model==LEGACY:return value
    if model==PREMIUM:return 30*(max(0,value)/30)**1.7
    raise ValueError("Unknown scoring model")
def component(raw,model=LEGACY):
    if not math.isfinite(raw):raise ValueError("Invalid total")
    if model==LEGACY:return max(0,min(100,raw/1.5))
    if model!=PREMIUM:raise ValueError("Unknown scoring model")
    x=max(0,raw/SCALE)
    return x if x<=KNEE else KNEE-(100-KNEE)*math.expm1(-(x-KNEE)/(100-KNEE))
def score(top,model=LEGACY):
    return component(sum(contribution(v,model)*f for v,f,_ in top),model)
