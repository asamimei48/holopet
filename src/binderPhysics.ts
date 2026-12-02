export type Pendulum = { angle: number; velocity: number };
export type BinderPhysicsSettings = { gravity: number; damping: number; maxAngle: number;
  maxAcceleration: number; bandLength: number; chainLength: number; motifLength: number };
const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));

// Angles use CSS screen coordinates. A positive angle swings a hanging object
// left, so acceleration of the window to the right produces positive torque.
export class BinderPhysics {
  band: Pendulum = { angle: 0, velocity: 0 };
  chain: Pendulum = { angle: 0, velocity: 0 };
  motif: Pendulum = { angle: 0, velocity: 0 };
  private x = 0; private y = 0;
  private lastX = 0; private lastY = 0;
  private vx = 0; private vy = 0;
  private settings: BinderPhysicsSettings;
  constructor(settings: BinderPhysicsSettings) { this.settings=settings; }
  reset(x = this.x, y = this.y) {
    this.x = this.lastX = x; this.y = this.lastY = y;
    this.vx = this.vy = 0;
    for (const p of [this.band, this.chain, this.motif]) p.angle = p.velocity = 0;
  }
  move(x: number, y: number) {
    if (!Number.isFinite(x + y)) return;
    // Monitor/DPI relocation and programmatic placement are not mouse impulses.
    if (Math.hypot(x-this.x, y-this.y)>500) { this.reset(x,y); return; }
    this.x=x; this.y=y;
  }
  step(dt: number) {
    if (dt<=0 || !Number.isFinite(dt)) return;
    if (dt>.15) { this.reset(); return; }
    const s=this.settings;
    const targetX=(this.x-this.lastX)/dt, targetY=(this.y-this.lastY)/dt;
    this.lastX=this.x; this.lastY=this.y;
    const blend=1-Math.exp(-dt/.05);
    const nextX=this.vx+(targetX-this.vx)*blend, nextY=this.vy+(targetY-this.vy)*blend;
    const ax=clamp((nextX-this.vx)/dt,s.maxAcceleration), ay=clamp((nextY-this.vy)/dt,s.maxAcceleration);
    this.vx=nextX; this.vy=nextY;
    const steps=Math.max(1,Math.ceil(dt*240)), h=dt/steps;
    const integrate=(p:Pendulum,length:number,x:number,y:number) => {
      const accel=(x*Math.cos(p.angle)+(y-s.gravity)*Math.sin(p.angle))/length-s.damping*p.velocity;
      p.velocity+=accel*h; p.angle+=p.velocity*h;
      const limit=s.maxAngle*Math.PI/180;
      if (Math.abs(p.angle)>limit) { p.angle=clamp(p.angle,limit); p.velocity*=-.15; }
      return accel;
    };
    for(let i=0;i<steps;i++) {
      integrate(this.band,s.bandLength,ax,ay);
      const ca=integrate(this.chain,s.chainLength,ax,ay);
      // The wolf's pivot is carried by the short chain, giving the two bodies
      // different inertia and a coupled secondary swing.
      const r=37.4, a=this.chain.angle, v=this.chain.velocity;
      integrate(this.motif,s.motifLength,
        clamp(ax-r*Math.cos(a)*ca+r*Math.sin(a)*v*v,s.maxAcceleration),
        clamp(ay-r*Math.sin(a)*ca-r*Math.cos(a)*v*v,s.maxAcceleration));
    }
  }
}
