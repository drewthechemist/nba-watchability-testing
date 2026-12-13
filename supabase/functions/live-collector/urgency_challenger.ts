// Challenger only: preserve the incumbent and compare later on chronological replays.
export function urgencyChallenger(base:number,period:number,remaining:number,margin:number){
 if(![base,period,remaining,margin].every(Number.isFinite)||base<0||base>100||!Number.isInteger(period)||period<1||margin<0||remaining<=0||remaining>(period>4?300:720))return null;
 // Ordinary early games have lower tune-in urgency. Exceptional achievements are applied later.
 const cap=period===1?52+8*(1-remaining/720):period===2?60+8*(1-remaining/720):period===3?68+10*(1-remaining/720):100;
 return Math.round(Math.min(base,cap)*10)/10;
}
