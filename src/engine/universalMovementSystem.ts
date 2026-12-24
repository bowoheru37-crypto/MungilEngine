import { LoopOnce, LoopRepeat } from 'three';
import { clamp } from './runtime/core.ts';
/** Universal, renderer-independent movement/combat FSM plus a structural Three.js AnimationMixer adapter. */
export type GameGenrePreset = 'action_rpg'|'open_world_survival'|'shooter_tps_fps'|'platformer_3d'|'fighting_arena'|'racing_vehicle'|'strategy_rts_sim'|'stealth_adventure';
export type UniversalStateName =
'idle'|'walk'|'run'|'sprint'|'crouch_walk'|'swim'|'fly_soar'|'jump_start'|'fall_loop'|'land'|'dodge_roll'|'dash_step'|'attack_light_1'|'attack_light_2'|'attack_light_3'|'attack_heavy'|'attack_air'|'block_guard'|'skill_dash_slash'|'skill_aoe_slam'|'skill_projectile'|'skill_ultimate'|'aim_shoot'|'behavior_patrol'|'behavior_alert'|'behavior_aggro'|'behavior_chase'|'behavior_flee'|'behavior_graze'|'stagger_hit'|'knockdown'|'death'|'gather_chop_mine'|'build_hammer'|'vehicle_drive'|'vehicle_drift'|'mount_gallop';
export type MovementMode = 'input'|'forward'|'backward'|'none';
export interface MovementStateConfig {
  readonly state: UniversalStateName; readonly clipName: string; readonly fallbackClipName: string;
  readonly loop: boolean; readonly speedMultiplier: number; readonly animationSpeedMultiplier: number;
  readonly movementMode: MovementMode; readonly canInterrupt: boolean; readonly durationSec: number;
  readonly activeHitboxWindow?: readonly [number,number]; readonly invulnerableWindow?: readonly [number,number];
  readonly comboWindow?: readonly [number,number]; readonly staminaCost?: number; readonly manaCost?: number;
  readonly nextStateOnFinish?: UniversalStateName;
}
const S=(state:UniversalStateName,clipName:string,fallbackClipName:string,loop:boolean,speedMultiplier:number,canInterrupt:boolean,durationSec:number,extra:Partial<MovementStateConfig>={}):MovementStateConfig=>({state,clipName,fallbackClipName,loop,speedMultiplier,animationSpeedMultiplier:1,movementMode:canInterrupt?'input':'forward',canInterrupt,durationSec,...extra});
export const UNIVERSAL_STATE_TABLE:Readonly<Record<UniversalStateName,MovementStateConfig>>={
 idle:S('idle','idle','Idle',true,0,true,1,{movementMode:'none'}), walk:S('walk','walk','Walk',true,1,true,1), run:S('run','run','Run',true,1.85,true,1), sprint:S('sprint','run','Sprint',true,2.5,true,1), crouch_walk:S('crouch_walk','walk','CrouchWalk',true,.55,true,1), swim:S('swim','swim','Swim',true,1.1,true,1), fly_soar:S('fly_soar','bird_fly_flap','Fly',true,2.4,true,1),
 jump_start:S('jump_start','jump_dodge','Jump',false,1.1,false,.4,{nextStateOnFinish:'fall_loop'}), fall_loop:S('fall_loop','jump_dodge','Fall',true,1,true,1), land:S('land','idle','Land',false,.5,true,.22,{nextStateOnFinish:'idle'}), dodge_roll:S('dodge_roll','jump_dodge','Roll',false,2.8,false,.48,{movementMode:'forward',invulnerableWindow:[.12,.72],staminaCost:15,nextStateOnFinish:'idle'}), dash_step:S('dash_step','skill_dash_thrust','Dash',false,3.4,false,.3,{movementMode:'forward',invulnerableWindow:[.05,.55],staminaCost:10,nextStateOnFinish:'idle'}),
 attack_light_1:S('attack_light_1','attack_light_combo','SwordSlash',false,.35,false,.48,{activeHitboxWindow:[.25,.6],comboWindow:[.6,.95],nextStateOnFinish:'idle'}), attack_light_2:S('attack_light_2','attack_light_combo','Punch',false,.45,false,.46,{activeHitboxWindow:[.2,.55],comboWindow:[.6,.95],nextStateOnFinish:'idle'}), attack_light_3:S('attack_light_3','attack_heavy_cleave','HeavySlash',false,.6,false,.62,{activeHitboxWindow:[.3,.75],nextStateOnFinish:'idle'}), attack_heavy:S('attack_heavy','attack_heavy_cleave','HeavyAttack',false,.2,false,.78,{activeHitboxWindow:[.4,.8],nextStateOnFinish:'idle'}), attack_air:S('attack_air','skill_aoe_nova','JumpAttack',false,.8,false,.58,{activeHitboxWindow:[.35,.85],nextStateOnFinish:'fall_loop'}), block_guard:S('block_guard','idle','Block',true,.25,true,1),
 skill_dash_slash:S('skill_dash_slash','skill_dash_thrust','SkillDash',false,3.8,false,.56,{movementMode:'forward',activeHitboxWindow:[.2,.75],manaCost:20,nextStateOnFinish:'idle'}), skill_aoe_slam:S('skill_aoe_slam','skill_aoe_nova','SkillAoE',false,.1,false,.72,{movementMode:'none',activeHitboxWindow:[.45,.85],manaCost:30,nextStateOnFinish:'idle'}), skill_projectile:S('skill_projectile','attack_light_combo','CastSpell',false,0,false,.52,{movementMode:'none',activeHitboxWindow:[.4,.5],manaCost:15,nextStateOnFinish:'idle'}), skill_ultimate:S('skill_ultimate','skill_aoe_nova','Ultimate',false,.5,false,1.1,{movementMode:'none',invulnerableWindow:[0,.9],activeHitboxWindow:[.5,.9],manaCost:50,nextStateOnFinish:'idle'}), aim_shoot:S('aim_shoot','attack_light_combo','Shoot',false,.7,true,.3,{activeHitboxWindow:[.1,.25],nextStateOnFinish:'idle'}),
 behavior_patrol:S('behavior_patrol','walk','Walk',true,.75,true,1), behavior_alert:S('behavior_alert','behavior_aggro_taunt','LookAround',false,0,true,.6,{movementMode:'none',nextStateOnFinish:'behavior_chase'}), behavior_aggro:S('behavior_aggro','behavior_aggro_taunt','Roar',false,0,false,.72,{movementMode:'none',nextStateOnFinish:'behavior_chase'}), behavior_chase:S('behavior_chase','run','Run',true,1.9,true,1), behavior_flee:S('behavior_flee','sprint','Run',true,2.2,true,1), behavior_graze:S('behavior_graze','idle','Eat',true,0,true,1,{movementMode:'none'}),
 stagger_hit:S('stagger_hit','behavior_stagger_hit','HitReact',false,.4,false,.36,{movementMode:'backward',nextStateOnFinish:'idle'}), knockdown:S('knockdown','behavior_death','Knockdown',false,.6,false,.9,{movementMode:'backward',invulnerableWindow:[.2,.9],nextStateOnFinish:'idle'}), death:S('death','behavior_death','Death',false,0,false,1,{movementMode:'none'}), gather_chop_mine:S('gather_chop_mine','attack_heavy_cleave','Interact',true,0,true,1,{movementMode:'none',activeHitboxWindow:[.4,.65]}), build_hammer:S('build_hammer','attack_light_combo','Work',true,0,true,1,{movementMode:'none'}),
 vehicle_drive:S('vehicle_drive','vehicle_drive_wheels','Drive',true,4.5,true,1), vehicle_drift:S('vehicle_drift','vehicle_drive_wheels','Drift',true,3.6,true,1), mount_gallop:S('mount_gallop','basic_walk_run','Gallop',true,3.2,true,1)
};
export interface EntityRuntimeController { entityId:string; genre:GameGenrePreset; currentState:UniversalStateName; stateElapsedSec:number; stateDurationSec:number; comboStep:number; position:[number,number,number]; velocity:[number,number,number]; yawRad:number; grounded:boolean; hp:number; maxHp:number; stamina:number; mana:number; }
export interface MovementInput { moveX:number; moveZ:number; sprint?:boolean; crouch?:boolean; jump?:boolean; attack?:boolean; heavyAttack?:boolean; block?:boolean; skillIndex?:number; dodge?:boolean; }
export interface MovementStepResult { activeClip:string; normalizedTime:number; hitboxActive:boolean; isInvulnerable:boolean; state:UniversalStateName; stateChanged:boolean; }
export const MOVEMENT_MAX_STEP_SEC=.1, MOVEMENT_GRAVITY=18, MOVEMENT_JUMP_SPEED=7.2, MOVEMENT_BASE_SPEED=4.2;
const COMBOS:readonly UniversalStateName[]=['attack_light_1','attack_light_2','attack_light_3'];
const LOCOMOTION=new Set<UniversalStateName>(['idle','walk','run','sprint','crouch_walk','swim','fly_soar','vehicle_drive','vehicle_drift','mount_gallop']);

const inside=(t:number,w?:readonly [number,number])=>!!w&&t>=w[0]&&t<=w[1];
function valid(c:EntityRuntimeController):boolean{return !!c&&typeof c.entityId==='string'&&!!c.entityId&&Object.hasOwn(UNIVERSAL_STATE_TABLE,c.currentState)&&Number.isFinite(c.stateElapsedSec)&&Number.isFinite(c.stateDurationSec)&&c.stateDurationSec>0&&Number.isFinite(c.yawRad)&&c.position?.length===3&&c.position.every(Number.isFinite)&&c.velocity?.length===3&&c.velocity.every(Number.isFinite)&&Number.isFinite(c.hp)&&Number.isFinite(c.maxHp)&&c.maxHp>0&&Number.isFinite(c.stamina)&&Number.isFinite(c.mana)&&Number.isInteger(c.comboStep)&&c.comboStep>=0;}
export function createEntityRuntimeController(entityId:string,genre:GameGenrePreset,overrides:Partial<Omit<EntityRuntimeController,'entityId'|'genre'>>={}):EntityRuntimeController{
 if(!entityId.trim())throw new TypeError('entityId must not be empty'); const b:EntityRuntimeController={entityId,genre,currentState:'idle',stateElapsedSec:0,stateDurationSec:1,comboStep:0,position:[0,0,0],velocity:[0,0,0],yawRad:0,grounded:true,hp:100,maxHp:100,stamina:100,mana:100}; const c={...b,...overrides,position:[...(overrides.position??b.position)] as [number,number,number],velocity:[...(overrides.velocity??b.velocity)] as [number,number,number]}; if(!valid(c))throw new TypeError('Invalid entity runtime controller'); c.hp=clamp(c.hp,0,c.maxHp); c.stamina=clamp(c.stamina,0,100); c.mana=clamp(c.mana,0,100); return c;
}
export class UniversalMovementEngine {
 requestState(c:EntityRuntimeController,next:UniversalStateName,force=false):boolean{
  if(!valid(c)||!Object.hasOwn(UNIVERSAL_STATE_TABLE,next)||(c.hp<=0&&next!=='death')||(c.currentState==='death'&&next!=='death'))return false; const cur=UNIVERSAL_STATE_TABLE[c.currentState],n=UNIVERSAL_STATE_TABLE[next]; if(c.currentState===next&&n.loop)return true; if(c.stamina<(n.staminaCost??0)||c.mana<(n.manaCost??0))return false; if(!force&&!cur.canInterrupt&&next!=='dodge_roll'&&next!=='dash_step'&&c.currentState!==next)return false;
  c.currentState=next;c.stateElapsedSec=0;c.stateDurationSec=n.durationSec;c.stamina=clamp(c.stamina-(n.staminaCost??0),0,100);c.mana=clamp(c.mana-(n.manaCost??0),0,100); if(next==='attack_light_1')c.comboStep=1;else if(next==='attack_light_2')c.comboStep=2;else if(next==='attack_light_3'||!COMBOS.includes(next))c.comboStep=0;return true;
 }
 step(c:EntityRuntimeController,dt:number,input:MovementInput):MovementStepResult{
  if(!valid(c))throw new TypeError('Invalid entity runtime controller'); if(!Number.isFinite(dt)||dt<0)throw new RangeError('dt must be finite and non-negative'); const d=Math.min(dt,MOVEMENT_MAX_STEP_SEC),start=c.currentState;
  const x=Number.isFinite(input.moveX)?input.moveX:0,z=Number.isFinite(input.moveZ)?input.moveZ:0,raw=Math.hypot(x,z),mag=Math.min(1,raw),dx=raw>1e-8?x/raw:0,dz=raw>1e-8?z/raw:0;
  let cfg=UNIVERSAL_STATE_TABLE[c.currentState]; c.stateElapsedSec+=d; let t=cfg.loop?(c.stateElapsedSec/cfg.durationSec)%1:clamp(c.stateElapsedSec/cfg.durationSec,0,1);
  if(!cfg.loop&&t>=1){const old=c.currentState;if(old==='death'){c.stateElapsedSec=cfg.durationSec;t=1;}else{this.requestState(c,old==='attack_air'?(c.grounded?'land':'fall_loop'):(cfg.nextStateOnFinish??'idle'),true);if(COMBOS.includes(old))c.comboStep=0;cfg=UNIVERSAL_STATE_TABLE[c.currentState];t=0;}}
  if(c.hp<=0&&c.currentState!=='death')this.requestState(c,'death',true);
  let acted=false;
  if(c.currentState!=='death'){
   if(input.dodge&&c.stamina>=15)acted=this.requestState(c,'dodge_roll',true);
   else if(input.skillIndex===1&&c.mana>=20)acted=this.requestState(c,'skill_dash_slash');
   else if(input.skillIndex===2&&c.mana>=30)acted=this.requestState(c,'skill_aoe_slam');
   else if(input.skillIndex===3&&c.mana>=50)acted=this.requestState(c,'skill_ultimate');
   else if(input.skillIndex===4&&c.mana>=15)acted=this.requestState(c,'skill_projectile');
   else if(input.heavyAttack)acted=this.requestState(c,'attack_heavy');
   else if(input.attack){if(!c.grounded)acted=this.requestState(c,'attack_air');else if(c.genre==='shooter_tps_fps')acted=this.requestState(c,'aim_shoot');else if(COMBOS.includes(c.currentState)){const a=UNIVERSAL_STATE_TABLE[c.currentState],p=c.stateElapsedSec/a.durationSec;if(inside(p,a.comboWindow)&&c.comboStep>0&&c.comboStep<3)acted=this.requestState(c,COMBOS[c.comboStep]!,true);}else acted=this.requestState(c,'attack_light_1');}
   else if(input.block)acted=this.requestState(c,'block_guard');
   else if(input.jump&&c.grounded){acted=this.requestState(c,'jump_start');if(acted){c.velocity[1]=MOVEMENT_JUMP_SPEED;c.grounded=false;}}
  }
  cfg=UNIVERSAL_STATE_TABLE[c.currentState]; if(!acted&&c.currentState!=='death'&&cfg.canInterrupt&&c.grounded){if(mag>.05){const n:UniversalStateName=c.genre==='racing_vehicle'?'vehicle_drive':input.crouch?'crouch_walk':input.sprint?'sprint':mag>.65?'run':'walk';if(LOCOMOTION.has(c.currentState)||cfg.canInterrupt)this.requestState(c,n);}else if(LOCOMOTION.has(c.currentState))this.requestState(c,'idle');}
  cfg=UNIVERSAL_STATE_TABLE[c.currentState];if(mag>.05)c.yawRad=Math.atan2(dx,dz);const speed=cfg.movementMode==='none'?0:cfg.movementMode==='forward'?MOVEMENT_BASE_SPEED*cfg.speedMultiplier:cfg.movementMode==='backward'?-MOVEMENT_BASE_SPEED*cfg.speedMultiplier:mag>.05?MOVEMENT_BASE_SPEED*cfg.speedMultiplier*mag:0;c.velocity[0]=Math.sin(c.yawRad)*speed;c.velocity[2]=Math.cos(c.yawRad)*speed;
  if(!c.grounded){c.velocity[1]-=MOVEMENT_GRAVITY*d;if(c.currentState==='jump_start'&&c.velocity[1]<=0)this.requestState(c,'fall_loop',true);}c.position[0]+=c.velocity[0]*d;c.position[1]+=c.velocity[1]*d;c.position[2]+=c.velocity[2]*d;
  if(c.position[1]<=0){c.position[1]=0;c.velocity[1]=0;if(!c.grounded){c.grounded=true;if(c.currentState!=='death')this.requestState(c,'land',true);}}
  if(!acted&&c.currentState!=='death'){c.stamina=clamp(c.stamina+12*d,0,100);c.mana=clamp(c.mana+6*d,0,100);}
  cfg=UNIVERSAL_STATE_TABLE[c.currentState];t=cfg.loop?(c.stateElapsedSec/cfg.durationSec)%1:clamp(c.stateElapsedSec/cfg.durationSec,0,1);
  return{activeClip:cfg.clipName,normalizedTime:t,hitboxActive:inside(t,cfg.activeHitboxWindow),isInvulnerable:inside(t,cfg.invulnerableWindow),state:c.currentState,stateChanged:start!==c.currentState};
 }
}
export interface MovementAnimationAction {isRunning():boolean;reset():this;enabled:boolean;setEffectiveTimeScale(v:number):this;setLoop(mode:number,repetitions:number):this;clampWhenFinished:boolean;fadeIn(sec:number):this;play():this;fadeOut(sec:number):this;}
export interface MovementAnimationClip {name:string;uuid:string;}
export interface MovementAnimationMixer {getRoot():unknown;clipAction(clip:any,root?:any):MovementAnimationAction;update(dt:number):unknown;stopAllAction():unknown;uncacheRoot(root:any):unknown;}
const clipKey=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
export class ThreeMovementAnimator {
 private readonly actions=new Map<string,MovementAnimationAction>(); private readonly clips=new Map<string,MovementAnimationClip>(); private current:MovementAnimationAction|null=null; private state:UniversalStateName|null=null; private disposed=false;
 private readonly mixer:MovementAnimationMixer; private readonly root:unknown; private readonly fadeSec:number; private readonly loopOnce:number; private readonly loopRepeat:number;
 constructor(mixer:MovementAnimationMixer,clips:readonly MovementAnimationClip[],root:unknown=mixer.getRoot(),fadeSec=.12,loopOnce=LoopOnce,loopRepeat=LoopRepeat){this.mixer=mixer;this.root=root;this.fadeSec=fadeSec;this.loopOnce=loopOnce;this.loopRepeat=loopRepeat;for(const c of clips){const k=clipKey(c.name);if(k&&!this.clips.has(k))this.clips.set(k,c);}}
 play(name:UniversalStateName,fade=this.fadeSec):boolean{if(this.disposed)return false;const cfg=UNIVERSAL_STATE_TABLE[name],clip=this.clips.get(clipKey(cfg.clipName))??this.clips.get(clipKey(cfg.fallbackClipName));if(!clip)return false;if(this.state===name&&this.current?.isRunning())return true;let action=this.actions.get(clip.uuid);if(!action){action=this.mixer.clipAction(clip,this.root);this.actions.set(clip.uuid,action);}const f=Number.isFinite(fade)?Math.max(0,fade):0;action.reset();action.enabled=true;action.setEffectiveTimeScale(cfg.animationSpeedMultiplier);action.setLoop(cfg.loop?this.loopRepeat:this.loopOnce,cfg.loop?Infinity:1);action.clampWhenFinished=!cfg.loop;action.fadeIn(f).play();if(this.current&&this.current!==action)this.current.fadeOut(f);this.current=action;this.state=name;return true;}
 update(dt:number):void{if(!this.disposed&&Number.isFinite(dt)&&dt>0)this.mixer.update(Math.min(dt,MOVEMENT_MAX_STEP_SEC));}
 get activeState():UniversalStateName|null{return this.state;}
 dispose():void{if(this.disposed)return;this.disposed=true;this.mixer.stopAllAction();this.mixer.uncacheRoot(this.root);this.actions.clear();this.clips.clear();this.current=null;this.state=null;}
}