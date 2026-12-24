/**
 * Offline Genre-Authentic Standalone HTML5 Game Generator (MungilEngine Tier-0).
 *
 * Emits strict-CSP, zero-external-dependency, mobile-responsive HTML5 games that match
 * the exact genre inferred from the user's Indonesian or English prompt:
 * - fighting: MUGEN-inspired 1v1 side-view fighter (rounds, timer, HP/super bars, guard,
 *             light/heavy/special projectile/super finisher, hitstop, combo counter, AI rival)
 * - racing: Top-down circuit arcade racer (4 varied tracks, 3 AI rivals, drift-boost,
 *           nitro, boost/oil pads, off-track drag, checkpoints, laps, minimap, engine audio)
 * - arcade_shooter: Vertical wave shooter with boss cycles, spread powerups, combo scoring
 * - puzzle: Match-3 crystal cascade board with swaps, chain combos, moves budget & auto-shuffle
 * - platformer / action_rpg / default: Multi-tier side-scroll action adventure with coyote time,
 *   dash-slash, shards, patrol enemies, boss & exit portal
 *
 * Driven by `diversifyConceptPrompt` so identical prompts produce wildly varied palettes,
 * sky/weather atmospheres, HUD styles, level/track geometry, movement feel, and audio scales.
 */

import {
  buildAiGamePackage,
  injectSandboxCspAndHardening,
  validateGeneratedGameHtml,
  type AiGameDimension,
  type AiGeneratedGamePackage,
} from './aiGameGenerator.ts';
import {
  diversifyConceptPrompt,
  type ConceptDiversificationPackage,
} from './conceptDiversifier.ts';
import { allocateNonRepeatingEntropy } from './entropy.ts';
import { inferGenreFromPrompt, type SupportedBlueprintGenre } from './generators.ts';
import { escapeHtml as escapeHtmlText } from './runtime/core.ts';

export const OFFLINE_GENRE_MODEL_ID = 'mungil-local-genre-forge-v1';

export interface OfflineGenreGameInput {
  prompt: string;
  dimension?: AiGameDimension;
  artStyle?: string;
  seed?: number;
  variationSalt?: number;
  genreOverride?: SupportedBlueprintGenre;
}

interface GenrePalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  ground: string;
  groundEdge: string;
  accent: string;
  primary: string;
  secondary: string;
  hudBg: string;
  hudText: string;
  hudBorder: string;
  particle: string;
}

function safeJsonForInlineScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function derivePalette(div: ConceptDiversificationPackage, artStyle: string): GenrePalette {
  const skyMap: Record<string, [string, string, string, string, string]> = {
    mountain_ridges: ['#1e1b4b', '#4c1d95', '#f59e0b', '#1e293b', '#f59e0b'],
    pagoda_skyline: ['#0f172a', '#1e3a5f', '#475569', '#1c1917', '#e11d48'],
    cyber_megacity: ['#090d1a', '#17153b', '#0e7490', '#111827', '#22d3ee'],
    floating_isles: ['#0c4a6e', '#38bdf8', '#fde68a', '#1e3a2f', '#34d399'],
    ancient_monoliths: ['#271412', '#7c2d12', '#f97316', '#1c1917', '#fb923c'],
    ocean_horizon: ['#0b192c', '#164e63', '#2dd4bf', '#172554', '#38bdf8'],
  };
  const sky = skyMap[div.weatherAtmosphere.backdropMotif] ?? skyMap.mountain_ridges!;
  const isRetro = artStyle === 'retro_8bit' || artStyle === 'pixel_art' || artStyle === 'retro_raycast';
  const primary = div.boundaries.lockedColorRgb
    ? `rgb(${div.boundaries.lockedColorRgb[0]},${div.boundaries.lockedColorRgb[1]},${div.boundaries.lockedColorRgb[2]})`
    : div.hudStyle.primaryHex;
  const hudBg =
    artStyle === 'watercolor_hand'
      ? 'rgba(46,38,34,0.82)'
      : artStyle === 'clay_pastel'
        ? 'rgba(42,36,56,0.86)'
        : artStyle === 'dark_gothic'
          ? 'rgba(12,10,16,0.92)'
          : artStyle === 'cyberpunk_neon'
            ? 'rgba(8,10,28,0.88)'
            : div.hudStyle.frameStyle === 'brushed_gold'
              ? 'rgba(30,22,12,0.88)'
              : div.hudStyle.frameStyle === 'scroll_border'
                ? 'rgba(28,18,16,0.9)'
                : div.hudStyle.frameStyle === 'scanline_wire'
                  ? 'rgba(6,16,28,0.86)'
                  : 'rgba(10,15,28,0.82)';
  return {
    skyTop: isRetro ? '#0a0d1a' : artStyle === 'clay_pastel' ? '#2c2540' : artStyle === 'dark_gothic' ? '#09090d' : artStyle === 'watercolor_hand' ? '#243044' : sky[0],
    skyMid: artStyle === 'cyberpunk_neon' ? '#1e1b4b' : artStyle === 'clay_pastel' ? '#5c5470' : sky[1],
    skyBot: artStyle === 'cyberpunk_neon' ? '#0891b2' : artStyle === 'clay_pastel' ? '#f4a261' : artStyle === 'dark_gothic' ? '#7c2d12' : artStyle === 'watercolor_hand' ? '#f5cac3' : sky[2],
    ground: artStyle === 'dark_gothic' ? '#14141c' : artStyle === 'clay_pastel' ? '#3d3448' : sky[3],
    groundEdge: artStyle === 'cyberpunk_neon' ? '#22d3ee' : artStyle === 'lowpoly_3d' ? '#34d399' : sky[4],
    accent: div.harmonicTriad.glowHex,
    primary,
    secondary: div.hudStyle.secondaryHex,
    hudBg,
    hudText: artStyle === 'watercolor_hand' ? '#faf4ec' : '#f8fafc',
    hudBorder: artStyle === 'cyberpunk_neon' ? '#22d3ee' : div.hudStyle.primaryHex,
    particle: div.weatherAtmosphere.particleKind === 'ember_sparks'
      ? '#fb923c'
      : div.weatherAtmosphere.particleKind === 'drifting_petals'
        ? '#fda4af'
        : div.weatherAtmosphere.particleKind === 'monsoon_rain'
          ? '#93c5fd'
          : div.weatherAtmosphere.particleKind === 'neon_shards'
            ? '#22d3ee'
            : '#fde68a',
  };
}

function scaleIntervalsForHint(hint: string): number[] {
  const lower = hint.toLowerCase();
  if (lower.includes('pelog')) return [0, 1, 3, 7, 8, 12];
  if (lower.includes('hirajoshi')) return [0, 2, 3, 7, 8, 12];
  if (lower.includes('phrygian')) return [0, 1, 3, 5, 7, 8, 10];
  if (lower.includes('dorian')) return [0, 2, 3, 5, 7, 9, 10];
  if (lower.includes('lydian')) return [0, 2, 4, 6, 7, 9, 11];
  if (lower.includes('mixolydian')) return [0, 2, 4, 5, 7, 9, 10];
  if (lower.includes('minor')) return [0, 2, 3, 5, 7, 8, 11];
  return [0, 2, 4, 7, 9, 12];
}

function isIndonesianPrompt(prompt: string): boolean {
  return /\b(buat|game|tarung|gelut|bertarung|balap|balapan|tembak|petualang|teka|pendekar|mobil|sirkuit|melompat|kuil|cahaya|merah|biru|hijau|musuh|skor|ronde)\b/i.test(prompt);
}

function sharedCss(pal: GenrePalette, artStyle: string, hudFrame: string): string {
  const radius =
    (artStyle === 'pixel_art' || artStyle === 'retro_8bit' || hudFrame === 'pixel_bevel')
      ? '0px'
      : (artStyle === 'lowpoly_3d' || artStyle === 'isometric_tactical' || hudFrame === 'chamfered')
        ? '4px'
        : artStyle === 'clay_pastel'
          ? '18px'
          : '12px';
  const pixelated = artStyle === 'pixel_art' || artStyle === 'retro_8bit' || artStyle === 'retro_raycast' ? 'image-rendering:pixelated;' : '';
  const canvasFilter =
    artStyle === 'watercolor_hand'
      ? 'saturate(0.92) contrast(0.96);'
      : artStyle === 'dark_gothic'
        ? 'contrast(1.12) brightness(0.94);'
        : artStyle === 'cyberpunk_neon'
          ? 'saturate(1.22) contrast(1.08);'
          : artStyle === 'clay_pastel'
            ? 'saturate(0.95) brightness(1.04);'
            : '';
  return `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;width:100%;max-width:100vw;height:100%;overflow:hidden;touch-action:none;user-select:none;background:#070b14;color:${pal.hudText};font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
#wrap{position:relative;width:100%;height:100%;display:flex;flex-direction:column}
canvas{display:block;width:100%;height:100%;${pixelated}${canvasFilter ? `filter:${canvasFilter}` : ''}}
.topbar{position:absolute;top:0;left:0;right:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;pointer-events:none;max-width:100%}
.topbar button{pointer-events:auto;min-height:36px;min-width:36px;padding:4px 10px;border:1px solid ${pal.hudBorder};border-radius:${radius};background:${pal.hudBg};color:${pal.hudText};font-weight:700;font-size:12px;cursor:pointer}
.badge{padding:4px 9px;border:1px solid ${pal.hudBorder};border-radius:${radius};background:${pal.hudBg};font-size:11px;font-weight:800;letter-spacing:.04em}
.overlay{position:absolute;inset:0;z-index:10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;background:rgba(6,10,20,0.62);text-align:center}
.card{max-width:440px;width:100%;padding:20px;border:2px solid ${pal.hudBorder};border-radius:${radius};background:${pal.hudBg}}
.card h1{margin:0 0 8px;font-size:clamp(20px,5vw,30px);color:${pal.accent};letter-spacing:.02em}
.card p{margin:4px 0;font-size:13px;color:#e2e8f0;line-height:1.45}
.playbtn{margin-top:12px;min-height:48px;padding:10px 28px;border:none;border-radius:${radius};background:${pal.primary};color:#08101c;font-size:16px;font-weight:900;letter-spacing:.06em;cursor:pointer}
.touchbar{position:absolute;bottom:8px;left:8px;right:8px;z-index:6;display:flex;justify-content:space-between;align-items:flex-end;gap:8px;pointer-events:none;max-width:calc(100% - 16px)}
.tgrp{display:flex;gap:6px;flex-wrap:wrap;pointer-events:auto}
.tbtn{min-width:48px;min-height:48px;padding:0 12px;border:2px solid ${pal.hudBorder};border-radius:${radius};background:${pal.hudBg};color:${pal.hudText};font-size:13px;font-weight:900;opacity:.88;cursor:pointer}
.tbtn:active{background:${pal.primary};color:#08101c}
.hidden{display:none!important}
@media(min-width:900px){.tbtn{min-width:44px;min-height:44px;opacity:.65}}
`;
}

function sharedAudioJs(): string {
  return `
var AC=null,muted=false,bgmTimer=null,bgmStep=0;
function unlockAudio(){if(!AC){try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){}}if(AC&&AC.state==='suspended'){try{AC.resume()}catch(e){}}}
function tone(freq,dur,type,vol,slide){
  if(muted||!AC)return;
  try{
    var t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();
    o.type=type||'triangle';o.frequency.setValueAtTime(Math.max(40,freq),t);
    if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(40,freq+slide),t+dur);
    g.gain.setValueAtTime(0.001,t);g.gain.linearRampToValueAtTime(vol||0.14,t+0.01);
    g.gain.exponentialRampToValueAtTime(0.001,t+dur);
    o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+dur+0.02);
  }catch(e){}
}
function noiseBurst(dur,vol){
  if(muted||!AC)return;
  try{
    var n=Math.max(256,Math.floor(AC.sampleRate*dur)),b=AC.createBuffer(1,n,AC.sampleRate),d=b.getChannelData(0);
    for(var i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n);
    var s=AC.createBufferSource(),g=AC.createGain();s.buffer=b;g.gain.value=vol||0.15;
    s.connect(g);g.connect(AC.destination);s.start();
  }catch(e){}
}
function startBgm(){
  stopBgm();
  var iv=Math.max(120,Math.round(60000/(CFG.bpm*2)));
  bgmTimer=setInterval(function(){
    if(muted||!AC||paused||mode!=='play')return;
    var sc=CFG.scale,idx=(bgmStep*2+(bgmStep%4===3?1:0))%sc.length;
    var f=CFG.rootHz*Math.pow(2,sc[idx]/12);
    tone(f,iv/1000*1.4,CFG.timbre==='synth'?'sawtooth':CFG.timbre==='brass'?'square':'triangle',0.045,0);
    if(bgmStep%4===0)tone(CFG.rootHz*0.5,0.22,'sine',0.08,-18);
    if(bgmStep%2===1)noiseBurst(0.04,0.03);
    bgmStep++;
  },iv);
}
function stopBgm(){if(bgmTimer){clearInterval(bgmTimer);bgmTimer=null;}}
`;
}

function sharedWeatherJs(): string {
  return `
var _wSeed=((typeof CFG!=='undefined'&&CFG&&CFG.seed)?CFG.seed:2026)>>>0;
function wRnd(){_wSeed=(_wSeed+0x6d2b79f5)>>>0;var t=Math.imul(_wSeed^(_wSeed>>>15),1|_wSeed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;}
var wParts=[];
for(var wi=0;wi<36;wi++)wParts.push({x:wRnd()*960,y:wRnd()*540,s:0.6+wRnd()*1.4,v:18+wRnd()*42});
function drawSkyAndWeather(ctx,W,H,t,dt,pal,kind,motif){
  var g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,pal.skyTop);g.addColorStop(0.58,pal.skyMid);g.addColorStop(1,pal.skyBot);
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.fillStyle='rgba(8,12,24,0.38)';
  if(motif==='cyber_megacity'){
    for(var bx=0;bx<W;bx+=58){var bh=70+((bx*37)%140);ctx.fillRect(bx,H-bh-80,46,bh+80);}
  }else if(motif==='pagoda_skyline'){
    for(var px=40;px<W;px+=180){var ph=90+((px*13)%60);ctx.fillRect(px,H-ph-90,42,ph+90);ctx.beginPath();ctx.moveTo(px-18,H-ph-90);ctx.lineTo(px+21,H-ph-125);ctx.lineTo(px+60,H-ph-90);ctx.closePath();ctx.fill();}
  }else if(motif==='floating_isles'){
    for(var fi=0;fi<5;fi++){var fx=(fi+0.5)*W/5,fy=H*0.28+Math.sin(t*0.7+fi*1.9)*14+(fi%2)*38,fw=68+(fi%3)*26;ctx.beginPath();ctx.ellipse(fx,fy,fw,14,0,0,6.283);ctx.fill();ctx.beginPath();ctx.moveTo(fx-fw*0.7,fy+4);ctx.lineTo(fx,fy+42+(fi%2)*18);ctx.lineTo(fx+fw*0.7,fy+4);ctx.closePath();ctx.fill();}
  }else if(motif==='ancient_monoliths'){
    for(var ax=30;ax<W;ax+=120){var ah=96+((ax*29)%88),aw=26+((ax*7)%18);ctx.fillRect(ax,H-ah-84,aw,ah+84);ctx.fillStyle='rgba(255,220,160,0.14)';ctx.fillRect(ax+aw*0.35,H-ah-70,4,ah*0.55);ctx.fillStyle='rgba(8,12,24,0.38)';}
  }else if(motif==='ocean_horizon'){
    ctx.beginPath();ctx.arc(W*0.72,H*0.42,46,0,6.283);ctx.fillStyle='rgba(255,244,214,0.22)';ctx.fill();
    ctx.fillStyle='rgba(8,12,24,0.36)';ctx.fillRect(0,H*0.62,W,H*0.38);
    ctx.strokeStyle='rgba(255,255,255,0.18)';ctx.lineWidth=2;
    for(var wv=0;wv<5;wv++){var wy=H*0.66+wv*22;ctx.beginPath();for(var wx=0;wx<=W;wx+=40){ctx.lineTo(wx,wy+Math.sin(wx*0.025+t*1.6+wv)*4);}ctx.stroke();}
  }else{
    ctx.beginPath();ctx.moveTo(0,H);
    for(var mx=0;mx<=W;mx+=80){ctx.lineTo(mx,H-140-Math.sin(mx*0.008+1.2)*45-Math.cos(mx*0.02)*22);}
    ctx.lineTo(W,H);ctx.closePath();ctx.fill();
  }
  ctx.fillStyle=pal.particle;ctx.strokeStyle=pal.particle;
  for(var i=0;i<wParts.length;i++){
    var p=wParts[i];
    if(kind==='monsoon_rain'){p.y+=p.v*6*dt;p.x-=22*dt;if(p.y>H){p.y=-10;p.x=wRnd()*W;}ctx.globalAlpha=0.38;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-5,p.y+14);ctx.stroke();}
    else if(kind==='ember_sparks'){p.y-=p.v*0.9*dt;p.x+=Math.sin(t*2+i)*14*dt;if(p.y<-10){p.y=H+8;p.x=wRnd()*W;}ctx.globalAlpha=0.65;ctx.beginPath();ctx.arc(p.x,p.y,p.s*2,0,6.283);ctx.fill();}
    else{p.y+=p.v*0.35*dt;p.x+=Math.sin(t+i)*18*dt;if(p.y>H+10){p.y=-10;p.x=wRnd()*W;}ctx.globalAlpha=0.5;ctx.beginPath();ctx.arc(p.x,p.y,p.s*2.2,0,6.283);ctx.fill();}
  }
  ctx.globalAlpha=1;
}
`;
}

function buildFightingGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const cfg = {
    title,
    seed: div.effectiveSeed,
    bpm: div.audioDirection.targetBpm,
    scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    timbre: div.audioDirection.timbre,
    rootHz,
    pal,
    weather: div.weatherAtmosphere.particleKind,
    motif: div.weatherAtmosphere.backdropMotif,
    hudFrame: div.hudStyle.frameStyle,
    hudMeter: div.hudStyle.meterStyle,
    p1Name: (div.variantTitle.split(':')[0] || 'VANGUARD').slice(0, 14).toUpperCase(),
    p2Name: (div.companionChemistry.bossTitle || 'RIVAL BOSS').slice(0, 14).toUpperCase(),
    p2Primary: div.hudStyle.secondaryHex,
    p2Accent: div.harmonicTriad.glowHex,
    speedMult: div.movementStyle.speedMultiplier,
    lblPlay: idLang ? 'MULAI DUEL' : 'FIGHT!',
    lblRound: idLang ? 'RONDE' : 'ROUND',
    lblWin: idLang ? 'MENANG K.O.!' : 'VICTORY K.O.!',
    lblLose: idLang ? 'KALAH!' : 'DEFEAT',
    lblRetry: idLang ? 'MAIN LAGI' : 'REMATCH',
    lblControls: idLang
      ? 'A/D Gerak · W Lompat · S Tahan · J Ringan · K Berat · L Jurus · U Super'
      : 'A/D Move · W Jump · S Guard · J Light · K Heavy · L Special · U Super',
    summary: `1v1 fighting arena in ${div.environmentTwist.biomeName} (${div.hudStyle.label}).`,
  };
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}">
<head>
<meta charset="utf-8">
<title>${escapeHtmlText(title)}</title>
<meta name="game-genre" content="Fighting (MUGEN-Style 1v1)">
<meta name="game-controls" content="${escapeHtmlText(cfg.lblControls)}">
<meta name="game-summary" content="${escapeHtmlText(cfg.summary)}">
<style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div class="topbar">
    <span class="badge" id="bStage">${escapeHtmlText(div.environmentTwist.biomeName)}</span>
    <div>
      <button id="btnMute" type="button">🔊</button>
      <button id="btnPause" type="button">⏸</button>
      <button id="btnReset" type="button">↻</button>
    </div>
  </div>
  <div class="overlay" id="ov">
    <div class="card">
      <h1 id="ovTitle">${escapeHtmlText(title)}</h1>
      <p id="ovSub">${escapeHtmlText(cfg.lblControls)}</p>
      <p style="font-size:11px;opacity:.8">${escapeHtmlText(div.hudStyle.label)} · ${escapeHtmlText(div.audioDirection.label)} · ${escapeHtmlText(div.weatherAtmosphere.label)}</p>
      <button class="playbtn" id="btnPlay" type="button">${escapeHtmlText(cfg.lblPlay)}</button>
    </div>
  </div>
  <div class="touchbar">
    <div class="tgrp">
      <button class="tbtn" data-k="left" type="button">◀</button>
      <button class="tbtn" data-k="down" type="button">🛡</button>
      <button class="tbtn" data-k="up" type="button">▲</button>
      <button class="tbtn" data-k="right" type="button">▶</button>
    </div>
    <div class="tgrp">
      <button class="tbtn" data-k="light" type="button">J</button>
      <button class="tbtn" data-k="heavy" type="button">K</button>
      <button class="tbtn" data-k="special" type="button">L</button>
      <button class="tbtn" data-k="super" type="button">★</button>
    </div>
  </div>
</div>
<script>(function(){
var CFG=${safeJsonForInlineScript(cfg)};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var W=960,H=540,GY=432,LB=58,RB=902;
var dpr=1,mode='title',paused=false,last=0,tSec=0,shake=0,hitstop=0,superFlash=0;
var round=1,timer=99,phase='fight',phaseT=0,banner='',bannerT=0;
var keys={},touch={};
var MOVES={
  light:{st:4,ac:5,rc:7,dmg:7,chip:1,mt:8,hs:12,bs:7,pb:125,rx:68,hy:30,oy:-58,fz:3,ln:0},
  heavy:{st:9,ac:6,rc:14,dmg:14,chip:2,mt:13,hs:20,bs:12,pb:210,rx:88,hy:38,oy:-52,fz:6,ln:0},
  special:{st:11,ac:8,rc:16,dmg:15,chip:3,mt:10,hs:22,bs:14,pb:240,rx:60,hy:34,oy:-54,fz:6,ln:0,proj:1},
  super:{st:9,ac:18,rc:18,dmg:28,chip:6,mt:0,hs:32,bs:18,pb:350,rx:126,hy:72,oy:-50,fz:10,ln:1,cost:100}
};
var p1,p2,projs=[],sparks=[];
${sharedAudioJs()}
${sharedWeatherJs()}
function mkF(id,name,x,fc,c1,c2){return{id:id,name:name,x:x,y:GY,vx:0,vy:0,fc:fc,hp:100,mt:0,st:'idle',sf:0,stun:0,hit:0,combo:0,ct:0,wins:0,c1:c1,c2:c2};}
function resetMatch(){
  round=1;timer=99;phase='fight';phaseT=0;projs=[];sparks=[];
  p1=mkF('p1',CFG.p1Name,300,1,CFG.pal.primary,CFG.pal.accent);
  p2=mkF('p2',CFG.p2Name,660,-1,CFG.p2Primary,CFG.p2Accent);
  banner=CFG.lblRound+' 1';bannerT=1.2;
}
function resetRound(){
  round++;timer=99;phase='fight';phaseT=0;projs=[];
  p1.x=300;p1.y=GY;p1.vx=0;p1.vy=0;p1.fc=1;p1.hp=100;p1.st='idle';p1.sf=0;p1.stun=0;p1.hit=0;p1.combo=0;
  p2.x=660;p2.y=GY;p2.vx=0;p2.vy=0;p2.fc=-1;p2.hp=100;p2.st='idle';p2.sf=0;p2.stun=0;p2.hit=0;p2.combo=0;
  banner=CFG.lblRound+' '+round;bannerT=1.2;
}
resetMatch();
function resize(){
  dpr=Math.min(window.devicePixelRatio||1,2);
  var r=cv.getBoundingClientRect();
  cv.width=Math.max(320,Math.floor(r.width*dpr));
  cv.height=Math.max(200,Math.floor(r.height*dpr));
}
window.addEventListener('resize',resize);resize();
function inp(k){return !!(keys[k]||touch[k]);}
window.addEventListener('keydown',function(e){
  var c=e.code;
  if(c==='KeyA'||c==='ArrowLeft')keys.left=1;
  if(c==='KeyD'||c==='ArrowRight')keys.right=1;
  if(c==='KeyW'||c==='ArrowUp')keys.up=1;
  if(c==='KeyS'||c==='ArrowDown')keys.down=1;
  if(c==='KeyJ'||c==='KeyZ')keys.light=1;
  if(c==='KeyK'||c==='KeyX')keys.heavy=1;
  if(c==='KeyL'||c==='KeyC')keys.special=1;
  if(c==='KeyU'||c==='Space')keys.super=1;
});
window.addEventListener('keyup',function(e){
  var c=e.code;
  if(c==='KeyA'||c==='ArrowLeft')keys.left=0;
  if(c==='KeyD'||c==='ArrowRight')keys.right=0;
  if(c==='KeyW'||c==='ArrowUp')keys.up=0;
  if(c==='KeyS'||c==='ArrowDown')keys.down=0;
  if(c==='KeyJ'||c==='KeyZ')keys.light=0;
  if(c==='KeyK'||c==='KeyX')keys.heavy=0;
  if(c==='KeyL'||c==='KeyC')keys.special=0;
  if(c==='KeyU'||c==='Space')keys.super=0;
});
var tbtns=document.querySelectorAll('.tbtn');
for(var i=0;i<tbtns.length;i++){(function(b){
  var k=b.getAttribute('data-k');
  b.addEventListener('pointerdown',function(e){e.preventDefault();unlockAudio();touch[k]=1;});
  var up=function(){touch[k]=0;};
  b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('pointerleave',up);
})(tbtns[i]);}
document.getElementById('btnPlay').addEventListener('click',function(){
  unlockAudio();resetMatch();mode='play';paused=false;
  document.getElementById('ov').classList.add('hidden');startBgm();
});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();resetMatch();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');});
function spawnSpark(x,y,col,n){for(var i=0;i<n&&sparks.length<48;i++){var a=wRnd()*6.283,v=80+wRnd()*260;sparks.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-60,l:0.22+wRnd()*0.18,c:col});}}
function aiInput(){
  var d=p1.x-p2.x,ad=Math.abs(d),r=Math.random(),o={};
  if(phase!=='fight')return o;
  if((p1.st==='light'||p1.st==='heavy'||p1.st==='special'||p1.st==='super')&&ad<155&&r<0.42){o.down=1;return o;}
  if(p2.mt>=100&&ad<145&&r<0.08){o.super=1;return o;}
  if(ad>210){if(r<0.03)o.special=1;else if(d>0)o.right=1;else o.left=1;}
  else if(ad>90){if(r<0.06)o.heavy=1;else if(r<0.08)o.special=1;else if(r<0.1)o.up=1;else if(d>0)o.right=1;else o.left=1;}
  else{if(r<0.11)o.light=1;else if(r<0.17)o.heavy=1;else if(r<0.21)o.down=1;}
  return o;
}
function isAtk(s){return s==='light'||s==='heavy'||s==='special'||s==='super';}
function hurt(a,d,m,proj){
  var blk=d.st==='guard';
  if(blk){
    d.hp=Math.max(1,d.hp-m.chip);d.st='blockstun';d.stun=m.bs;d.vx=a.fc*m.pb*0.6;
    a.mt=Math.min(100,a.mt+4);d.mt=Math.min(100,d.mt+5);
    hitstop=Math.max(hitstop,2);spawnSpark(d.x-a.fc*18,d.y-55,'#93c5fd',6);tone(220,0.08,'square',0.12,-80);return;
  }
  a.combo=a.ct>0?a.combo+1:1;a.ct=1.1;
  var sc=Math.max(0.45,1-(a.combo-1)*0.1);
  d.hp=Math.max(0,d.hp-Math.max(1,Math.round(m.dmg*sc)));
  d.st=m.ln||d.hp<=0?'knock':'hitstun';d.stun=m.hs;d.vx=a.fc*m.pb;
  if(m.ln||d.hp<=0)d.vy=-340;
  a.mt=Math.min(100,a.mt+m.mt);d.mt=Math.min(100,d.mt+6);
  hitstop=Math.max(hitstop,proj?4:m.fz);shake=Math.min(14,m.fz*1.7);
  spawnSpark(d.x,d.y-54,a.c2,10);noiseBurst(0.09,0.18);tone(m.ln?140:260,0.14,'sawtooth',0.16,-140);
}
function updF(f,o,c,dt){
  var gnd=f.y>=GY-0.5;
  if(f.ct>0){f.ct=Math.max(0,f.ct-dt);if(!f.ct)f.combo=0;}
  if(f.st==='hitstun'||f.st==='blockstun'||f.st==='knock'){f.stun--;if(gnd&&f.stun<=0&&f.hp>0){f.st='idle';f.sf=0;}}
  else if(isAtk(f.st)){
    f.sf++;var m=MOVES[f.st];
    if(m.proj&&f.sf===m.st&&projs.length<10){projs.push({own:f.id,x:f.x+f.fc*44,y:f.y-54,vx:f.fc*470,l:1.5,c:f.c2});tone(520,0.15,'sawtooth',0.12,240);}
    if(f.sf>=m.st+m.ac+m.rc){f.st=gnd?'idle':'jump';f.sf=0;f.hit=0;}
  }else if(f.st!=='ko'&&f.st!=='win'&&phase==='fight'){
    if(gnd)f.fc=o.x>=f.x?1:-1;
    if(c.super&&f.mt>=100){f.mt-=100;f.st='super';f.sf=0;f.hit=0;f.vx=f.fc*190;superFlash=14;tone(180,0.38,'sawtooth',0.2,480);}
    else if(c.special){f.st='special';f.sf=0;f.hit=0;f.vx*=0.25;}
    else if(c.heavy){f.st='heavy';f.sf=0;f.hit=0;f.vx*=0.35;}
    else if(c.light){f.st='light';f.sf=0;f.hit=0;f.vx*=0.45;}
    else if(c.down){f.st='guard';f.vx*=0.5;}
    else if(gnd&&c.up){f.vy=-620;f.y-=1;f.st='jump';f.vx=((c.right?1:0)-(c.left?1:0))*250*CFG.speedMult;tone(260,0.12,'triangle',0.08,160);}
    else if(gnd){var mx=(c.right?1:0)-(c.left?1:0);if(mx){f.vx=mx*245*CFG.speedMult;f.st='walk';}else{f.vx*=0.72;f.st='idle';}}
  }
  f.x+=f.vx*dt;if(gnd&&f.st!=='walk')f.vx*=0.84;
  f.vy+=1650*dt;f.y+=f.vy*dt;if(f.y>=GY){f.y=GY;f.vy=0;if(f.st==='jump')f.st='idle';}
  f.x=Math.max(LB,Math.min(RB,f.x));
}
function boxHit(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
function drawFighter(f){
  ctx.save();ctx.translate(f.x,f.y);
  ctx.fillStyle='rgba(0,0,0,0.38)';ctx.beginPath();ctx.ellipse(0,2,28,8,0,0,6.283);ctx.fill();
  ctx.scale(f.fc,1);
  var bob=Math.sin(tSec*6+(f.id==='p1'?0:2))*3;
  if(f.st==='knock'||f.st==='ko'){ctx.rotate(-1.2);ctx.translate(-12,-14);}
  // Scarf / cape
  ctx.fillStyle=f.c2;ctx.beginPath();ctx.moveTo(-8,-66+bob);ctx.lineTo(-34-Math.sin(tSec*8)*6,-34+bob);ctx.lineTo(-14,-24+bob);ctx.closePath();ctx.fill();
  // Legs
  var leg=f.st==='walk'?Math.sin(tSec*14)*12:0;
  ctx.strokeStyle='#0f172a';ctx.lineWidth=11;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(-8,-28);ctx.lineTo(-12+leg,0);ctx.moveTo(8,-28);ctx.lineTo(12-leg,0);ctx.stroke();
  ctx.strokeStyle=f.c1;ctx.lineWidth=6;
  ctx.beginPath();ctx.moveTo(-8,-28);ctx.lineTo(-12+leg,0);ctx.moveTo(8,-28);ctx.lineTo(12-leg,0);ctx.stroke();
  // Torso
  ctx.fillStyle=f.c1;ctx.strokeStyle='#0f172a';ctx.lineWidth=3;
  ctx.beginPath();ctx.roundRect(-17,-72+bob,34,46,8);ctx.fill();ctx.stroke();
  ctx.fillStyle=f.c2;ctx.fillRect(-17,-42+bob,34,7);
  // Head
  ctx.fillStyle='#fde68a';ctx.beginPath();ctx.arc(2,-86+bob,14,0,6.283);ctx.fill();ctx.stroke();
  ctx.fillStyle=f.c1;ctx.beginPath();ctx.arc(2,-90+bob,14,Math.PI,0);ctx.fill();
  ctx.fillStyle=f.c2;ctx.fillRect(-14,-90+bob,30,5);
  // Arms & smear FX
  var reach=isAtk(f.st)?MOVES[f.st].rx:24;
  ctx.strokeStyle='#fde68a';ctx.lineWidth=8;
  ctx.beginPath();ctx.moveTo(6,-60+bob);ctx.lineTo(isAtk(f.st)?reach-14:22,-54+bob);ctx.stroke();
  if(isAtk(f.st)){
    ctx.strokeStyle=f.c2;ctx.lineWidth=f.st==='super'?18:9;ctx.globalAlpha=0.72;
    ctx.beginPath();ctx.arc(16,-54+bob,reach-10,-0.45,0.45);ctx.stroke();ctx.globalAlpha=1;
  }
  if(f.st==='guard'){ctx.strokeStyle='#60a5fa';ctx.lineWidth=4;ctx.beginPath();ctx.arc(16,-52+bob,36,-1.1,1.1);ctx.stroke();}
  ctx.restore();
}
function drawHud(){
  var p1r=p1.hp/100,p2r=p2.hp/100;
  // Timer box
  ctx.fillStyle=CFG.pal.hudBg;ctx.strokeStyle=CFG.pal.hudBorder;ctx.lineWidth=2;
  ctx.fillRect(442,38,76,48);ctx.strokeRect(442,38,76,48);
  ctx.fillStyle=CFG.pal.accent;ctx.font='900 28px system-ui';ctx.textAlign='center';ctx.fillText(String(Math.ceil(timer)),480,72);
  // HP bars
  ctx.save();if(CFG.hudMeter==='slanted_bar')ctx.transform(1,0,-0.16,1,0,0);
  ctx.fillStyle='rgba(15,23,42,0.88)';ctx.fillRect(52,44,376,24);ctx.fillRect(532,44,376,24);
  ctx.fillStyle=p1.hp<28?'#ef4444':CFG.pal.primary;ctx.fillRect(52+376*(1-p1r),44,376*p1r,24);
  ctx.fillStyle=p2.hp<28?'#ef4444':CFG.p2Primary;ctx.fillRect(532,44,376*p2r,24);
  ctx.strokeStyle=CFG.pal.hudBorder;ctx.lineWidth=2;ctx.strokeRect(52,44,376,24);ctx.strokeRect(532,44,376,24);
  ctx.restore();
  // Super meters
  ctx.fillStyle='rgba(15,23,42,0.85)';ctx.fillRect(52,74,210,10);ctx.fillRect(698,74,210,10);
  ctx.fillStyle=p1.mt>=100?'#fde047':'#38bdf8';ctx.fillRect(52,74,210*(p1.mt/100),10);
  ctx.fillStyle=p2.mt>=100?'#fde047':'#38bdf8';ctx.fillRect(698+210*(1-p2.mt/100),74,210*(p2.mt/100),10);
  // Names & round pips
  ctx.fillStyle='#f8fafc';ctx.font='800 13px system-ui';
  ctx.textAlign='left';ctx.fillText(p1.name,56,99);
  ctx.textAlign='right';ctx.fillText(p2.name,904,99);
  for(var i=0;i<2;i++){
    ctx.fillStyle=p1.wins>i?'#facc15':'#334155';ctx.beginPath();ctx.arc(410-i*20,94,6,0,6.283);ctx.fill();
    ctx.fillStyle=p2.wins>i?'#facc15':'#334155';ctx.beginPath();ctx.arc(550+i*20,94,6,0,6.283);ctx.fill();
  }
  // Combos
  if(p1.combo>=2){ctx.fillStyle='#fde047';ctx.font='900 28px system-ui';ctx.textAlign='left';ctx.fillText(p1.combo+' HIT!',58,150);}
  if(p2.combo>=2){ctx.fillStyle='#38bdf8';ctx.font='900 28px system-ui';ctx.textAlign='right';ctx.fillText(p2.combo+' HIT!',902,150);}
  if(bannerT>0){ctx.fillStyle='#fde047';ctx.font='900 54px system-ui';ctx.textAlign='center';ctx.fillText(banner,480,250);}
}
function loop(now){
  requestAnimationFrame(loop);
  var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    if(bannerT>0)bannerT=Math.max(0,bannerT-dt);
    if(shake>0)shake=Math.max(0,shake-dt*36);
    if(phase==='round_over'){
      phaseT-=dt;
      if(phaseT<=0){
        if(p1.wins>=2||p2.wins>=2){
          mode='over';stopBgm();
          document.getElementById('ovTitle').textContent=p1.wins>=2?CFG.lblWin:CFG.lblLose;
          document.getElementById('ovSub').textContent=p1.name+' '+p1.wins+' - '+p2.wins+' '+p2.name;
          document.getElementById('btnPlay').textContent=CFG.lblRetry;
          document.getElementById('ov').classList.remove('hidden');
        }else resetRound();
      }
    }else if(superFlash>0){superFlash--;}
    else if(hitstop>0){hitstop--;}
    else{
      updF(p1,p2,{left:inp('left'),right:inp('right'),up:inp('up'),down:inp('down'),light:inp('light'),heavy:inp('heavy'),special:inp('special'),super:inp('super')},dt);
      updF(p2,p1,aiInput(),dt);
      var dx=p2.x-p1.x;if(Math.abs(dx)<46&&Math.abs(p1.y-p2.y)<72){var sh=(46-Math.abs(dx))*0.5,sg=dx>=0?1:-1;p1.x=Math.max(LB,p1.x-sg*sh);p2.x=Math.min(RB,p2.x+sg*sh);}
      [[p1,p2],[p2,p1]].forEach(function(pr){
        var a=pr[0],d=pr[1];if(a.hit||!isAtk(a.st))return;var m=MOVES[a.st];
        if(a.sf>=m.st&&a.sf<m.st+m.ac){
          var hb={x:a.fc===1?a.x+8:a.x-8-m.rx,y:a.y+m.oy-m.hy*0.5,w:m.rx,h:m.hy};
          var db={x:d.x-24,y:d.y-92,w:48,h:92};
          if(boxHit(hb,db)){a.hit=1;hurt(a,d,m,0);}
        }
      });
      for(var i=projs.length-1;i>=0;i--){
        var pj=projs[i];pj.x+=pj.vx*dt;pj.l-=dt;
        var a=pj.own==='p1'?p1:p2,d=pj.own==='p1'?p2:p1;
        if(boxHit({x:pj.x-16,y:pj.y-16,w:32,h:32},{x:d.x-24,y:d.y-92,w:48,h:92})){hurt(a,d,MOVES.special,1);projs.splice(i,1);continue;}
        if(pj.l<=0||pj.x<0||pj.x>W)projs.splice(i,1);
      }
      timer=Math.max(0,timer-dt);
      if(p1.hp<=0||p2.hp<=0||timer<=0){
        phase='round_over';phaseT=1.6;banner='K.O.!';bannerT=1.5;noiseBurst(0.25,0.22);tone(110,0.4,'sawtooth',0.2,-60);
        if(p1.hp>=p2.hp){p1.wins++;p1.st='win';p2.st='ko';}else{p2.wins++;p2.st='win';p1.st='ko';}
      }
    }
    for(var s=sparks.length-1;s>=0;s--){var sp=sparks[s];sp.x+=sp.vx*dt;sp.y+=sp.vy*dt;sp.vy+=600*dt;sp.l-=dt;if(sp.l<=0)sparks.splice(s,1);}
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  if(shake>0)ctx.translate((Math.random()-0.5)*shake,(Math.random()-0.5)*shake);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  // Stage floor
  ctx.fillStyle=CFG.pal.ground;ctx.fillRect(0,GY,W,H-GY);
  ctx.fillStyle=CFG.pal.groundEdge;ctx.fillRect(0,GY,W,6);
  ctx.strokeStyle='rgba(255,255,255,0.12)';ctx.lineWidth=2;
  for(var fx=0;fx<W;fx+=80){ctx.beginPath();ctx.moveTo(fx,GY);ctx.lineTo(fx-60,H);ctx.stroke();}
  if(superFlash>0){ctx.fillStyle='rgba(253,224,71,0.26)';ctx.fillRect(0,0,W,H);}
  drawFighter(p1);drawFighter(p2);
  for(var j=0;j<projs.length;j++){var pj=projs[j];ctx.fillStyle=pj.c;ctx.beginPath();ctx.arc(pj.x,pj.y,16,0,6.283);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(pj.x,pj.y,8,0,6.283);ctx.fill();}
  for(var k=0;k<sparks.length;k++){var sp=sparks[k];ctx.fillStyle=sp.c;ctx.fillRect(sp.x-3,sp.y-3,6,6);}
  drawHud();
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script>
</body>
</html>`;
}

function buildRacingGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
  seed: number,
): string {
  const tracks = [
    [[260, 465], [520, 465], [740, 430], [820, 310], [730, 210], [570, 225], [470, 120], [270, 110], [140, 205], [150, 370]],
    [[240, 465], [500, 465], [710, 455], [825, 355], [790, 225], [645, 170], [505, 240], [355, 120], [170, 145], [120, 310]],
    [[250, 470], [690, 470], [830, 390], [800, 280], [620, 295], [560, 170], [760, 115], [460, 95], [180, 135], [135, 325]],
    [[300, 455], [660, 455], [810, 365], [810, 205], [660, 115], [300, 115], [150, 205], [150, 365]],
  ];
  const trackIdx = seed % tracks.length;
  const trackNames = ['Apex S-Curve GP', 'Coastal Chicane', 'Hairpin Canyon', 'Grand Oval Speedway'];
  const cfg = {
    title,
    seed,
    bpm: Math.max(114, div.audioDirection.targetBpm),
    scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    timbre: div.audioDirection.timbre,
    rootHz,
    pal,
    weather: div.weatherAtmosphere.particleKind,
    motif: div.weatherAtmosphere.backdropMotif,
    wps: tracks[trackIdx]!,
    trackName: trackNames[trackIdx]!,
    laps: 3,
    lblPlay: idLang ? 'MULAI BALAP' : 'RACE!',
    lblFinish: idLang ? 'FINIS!' : 'FINISH!',
    lblRetry: idLang ? 'BALAP LAGI' : 'RACE AGAIN',
    lblControls: idLang
      ? 'W/▲ Gas · S/▼ Rem · A/D Belok · Shift Drift · Spasi Nitro'
      : 'W/▲ Gas · S/▼ Brake · A/D Steer · Shift Drift · Space Nitro',
    summary: `Circuit racing game on ${trackNames[trackIdx]} (${div.hudStyle.label}).`,
  };
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}">
<head>
<meta charset="utf-8">
<title>${escapeHtmlText(title)}</title>
<meta name="game-genre" content="Arcade Racing">
<meta name="game-controls" content="${escapeHtmlText(cfg.lblControls)}">
<meta name="game-summary" content="${escapeHtmlText(cfg.summary)}">
<style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div class="topbar">
    <span class="badge">${escapeHtmlText(cfg.trackName)} · ${escapeHtmlText(div.environmentTwist.biomeName)}</span>
    <div>
      <button id="btnMute" type="button">🔊</button>
      <button id="btnPause" type="button">⏸</button>
      <button id="btnReset" type="button">↻</button>
    </div>
  </div>
  <div class="overlay" id="ov">
    <div class="card">
      <h1 id="ovTitle">${escapeHtmlText(title)}</h1>
      <p id="ovSub">${escapeHtmlText(cfg.lblControls)}</p>
      <p style="font-size:11px;opacity:.8">${escapeHtmlText(cfg.trackName)} · ${escapeHtmlText(div.hudStyle.label)} · ${escapeHtmlText(div.audioDirection.label)}</p>
      <button class="playbtn" id="btnPlay" type="button">${escapeHtmlText(cfg.lblPlay)}</button>
    </div>
  </div>
  <div class="touchbar">
    <div class="tgrp">
      <button class="tbtn" data-k="left" type="button">◀</button>
      <button class="tbtn" data-k="right" type="button">▶</button>
    </div>
    <div class="tgrp">
      <button class="tbtn" data-k="drift" type="button">DRIFT</button>
      <button class="tbtn" data-k="nitro" type="button">⚡</button>
      <button class="tbtn" data-k="throttle" type="button">GAS</button>
    </div>
  </div>
</div>
<script>(function(){
var CFG=${safeJsonForInlineScript(cfg)};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var W=960,H=540,HW=54,dpr=1,mode='title',paused=false,last=0,tSec=0,raceT=0;
var keys={},touch={},cars=[],pads=[],skids=[];
${sharedAudioJs()}
${sharedWeatherJs()}
function distSeg(px,py,ax,ay,bx,by){var dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/l));return Math.hypot(px-ax-dx*t,py-ay-dy*t);}
function onTrack(x,y){var best=999,wp=CFG.wps;for(var i=0;i<wp.length;i++){var a=wp[i],b=wp[(i+1)%wp.length],d=distSeg(x,y,a[0],a[1],b[0],b[1]);if(d<best)best=d;}return best<=HW;}
function wrapA(a){while(a>Math.PI)a-=6.28318;while(a<-Math.PI)a+=6.28318;return a;}
function resetRace(){
  raceT=0;skids=[];var wp=CFG.wps,a0=Math.atan2(wp[1][1]-wp[0][1],wp[1][0]-wp[0][0]);
  var nx=-Math.sin(a0),ny=Math.cos(a0);
  pads=[{x:wp[2][0],y:wp[2][1],k:'boost'},{x:wp[Math.floor(wp.length*0.6)][0],y:wp[Math.floor(wp.length*0.6)][1],k:'boost'},{x:wp[Math.floor(wp.length*0.4)][0],y:wp[Math.floor(wp.length*0.4)][1],k:'oil'}];
  var specs=[['YOU',1,CFG.pal.primary,CFG.pal.accent,0,1,12,16],['VIPER',0,'#0ea5e9','#bae6fd',-14,0.93,12,-16],['DRIFT',0,'#10b981','#a7f3d0',14,0.88,42,16],['SPARK',0,'#a855f7','#f5d0fe',0,0.84,42,-16]];
  cars=specs.map(function(s){return{name:s[0],pl:s[1],c1:s[2],c2:s[3],off:s[4],sk:s[5],x:wp[0][0]-Math.cos(a0)*s[6]+nx*s[7],y:wp[0][1]-Math.sin(a0)*s[6]+ny*s[7],vx:0,vy:0,a:a0,sp:0,ni:55,dc:0,dr:0,mt:0,hz:0,lap:1,cp:1,pr:0,rk:1,fin:0};});
}
resetRace();
function resize(){dpr=Math.min(window.devicePixelRatio||1,2);var r=cv.getBoundingClientRect();cv.width=Math.max(320,Math.floor(r.width*dpr));cv.height=Math.max(200,Math.floor(r.height*dpr));}
window.addEventListener('resize',resize);resize();
function inp(k){return !!(keys[k]||touch[k]);}
window.addEventListener('keydown',function(e){var c=e.code;if(c==='KeyW'||c==='ArrowUp')keys.throttle=1;if(c==='KeyS'||c==='ArrowDown')keys.brake=1;if(c==='KeyA'||c==='ArrowLeft')keys.left=1;if(c==='KeyD'||c==='ArrowRight')keys.right=1;if(c==='ShiftLeft'||c==='ShiftRight')keys.drift=1;if(c==='Space')keys.nitro=1;});
window.addEventListener('keyup',function(e){var c=e.code;if(c==='KeyW'||c==='ArrowUp')keys.throttle=0;if(c==='KeyS'||c==='ArrowDown')keys.brake=0;if(c==='KeyA'||c==='ArrowLeft')keys.left=0;if(c==='KeyD'||c==='ArrowRight')keys.right=0;if(c==='ShiftLeft'||c==='ShiftRight')keys.drift=0;if(c==='Space')keys.nitro=0;});
var tbtns=document.querySelectorAll('.tbtn');
for(var i=0;i<tbtns.length;i++){(function(b){var k=b.getAttribute('data-k');b.addEventListener('pointerdown',function(e){e.preventDefault();unlockAudio();touch[k]=1;});var up=function(){touch[k]=0;};b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('pointerleave',up);})(tbtns[i]);}
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();resetRace();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();resetRace();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');});
function stepCar(c,ci,dt){
  var sd=(ci.r?1:0)-(ci.l?1:0),road=onTrack(c.x,c.y);
  if(c.hz>0){c.hz=Math.max(0,c.hz-dt);c.a+=7.2*dt;c.sp*=0.94;}
  else{
    var dr=ci.dr&&sd&&c.sp>110;
    if(dr){c.dr=1;c.dc=Math.min(1.5,c.dc+dt);if(skids.length<120)skids.push({x:c.x,y:c.y,l:1.4});}
    else{if(c.dr&&c.dc>=0.45){c.mt=0.8;c.ni=Math.min(100,c.ni+16);if(c.pl)tone(440,0.18,'sawtooth',0.12,260);}c.dr=0;c.dc=0;}
    var un=ci.ni&&c.ni>1;if(un)c.ni=Math.max(0,c.ni-28*dt);if(c.mt>0)c.mt=Math.max(0,c.mt-dt);
    var ms=(c.pl?290:275*c.sk)*(road?1:0.58)*(un?1.28:1)*(c.mt>0?1.2:1);
    if(ci.th)c.sp=Math.min(ms,c.sp+(c.pl?360:320*c.sk)*dt);
    else if(ci.br)c.sp=Math.max(-80,c.sp-380*dt);
    else c.sp*=Math.pow(0.28,dt);
    if(c.sp>ms)c.sp+=(ms-c.sp)*Math.min(1,dt*4);
    c.a=wrapA(c.a+sd*(c.dr?3.5:2.7)*Math.min(1,Math.abs(c.sp)/75)*(c.sp>=0?1:-1)*dt);
  }
  var bl=Math.min(1,(c.dr?3.1:road?8.5:4.5)*dt);
  c.vx+=(Math.cos(c.a)*c.sp-c.vx)*bl;c.vy+=(Math.sin(c.a)*c.sp-c.vy)*bl;
  c.x=Math.max(24,Math.min(936,c.x+c.vx*dt));c.y=Math.max(24,Math.min(516,c.y+c.vy*dt));
  for(var p=0;p<pads.length;p++){var pd=pads[p];if(Math.hypot(c.x-pd.x,c.y-pd.y)<30){if(pd.k==='boost'){var wb=c.mt>0.2;c.mt=Math.max(c.mt,0.75);c.ni=Math.min(100,c.ni+8*dt*5);if(c.pl&&!wb)tone(620,0.16,'triangle',0.1,300);}else if(c.hz<=0){c.hz=0.55;if(c.pl)noiseBurst(0.18,0.14);}}}
  var wp=CFG.wps,tg=wp[c.cp];
  if(Math.hypot(c.x-tg[0],c.y-tg[1])<HW+28){
    if(c.cp===0){
      if(c.lap>=CFG.laps){c.fin=1;if(c.pl){mode='over';stopBgm();tone(523,0.4,'triangle',0.16,260);document.getElementById('ovTitle').textContent=CFG.lblFinish+' #'+c.rk;document.getElementById('ovSub').textContent=raceT.toFixed(2)+'s · '+CFG.trackName;document.getElementById('btnPlay').textContent=CFG.lblRetry;document.getElementById('ov').classList.remove('hidden');}}
      else{c.lap++;if(c.pl)tone(660,0.2,'triangle',0.14,220);}
    }
    c.cp=(c.cp+1)%wp.length;
  }
  c.pr=(c.fin?CFG.laps+1:c.lap)*wp.length+(c.cp===0?wp.length:c.cp)-Math.min(0.99,Math.hypot(tg[0]-c.x,tg[1]-c.y)/600);
}
function drawTrack(){
  var wp=CFG.wps;ctx.lineCap='round';ctx.lineJoin='round';
  function trace(){ctx.beginPath();ctx.moveTo(wp[0][0],wp[0][1]);for(var i=1;i<wp.length;i++)ctx.lineTo(wp[i][0],wp[i][1]);ctx.closePath();}
  trace();ctx.strokeStyle=CFG.pal.primary;ctx.lineWidth=HW*2+16;ctx.stroke();
  trace();ctx.strokeStyle='#1f2937';ctx.lineWidth=HW*2;ctx.stroke();
  trace();ctx.strokeStyle='rgba(255,255,255,0.22)';ctx.setLineDash([16,18]);ctx.lineWidth=3;ctx.stroke();ctx.setLineDash([]);
  // Start/finish checkered line
  var a0=Math.atan2(wp[1][1]-wp[0][1],wp[1][0]-wp[0][0]);
  ctx.save();ctx.translate(wp[0][0],wp[0][1]);ctx.rotate(a0);
  for(var y=-HW;y<HW;y+=12){ctx.fillStyle=(Math.floor((y+HW)/12)%2)?'#fff':'#0f172a';ctx.fillRect(-6,y,12,12);}
  ctx.restore();
  for(var p=0;p<pads.length;p++){var pd=pads[p];ctx.fillStyle=pd.k==='boost'?'#22d3ee':'#111827';ctx.strokeStyle=pd.k==='boost'?'#fff':'#f97316';ctx.lineWidth=2;ctx.beginPath();ctx.arc(pd.x,pd.y,18,0,6.283);ctx.fill();ctx.stroke();}
}
function drawCar(c){
  ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
  ctx.fillStyle='rgba(0,0,0,0.4)';ctx.fillRect(-16,-9,32,20);
  if(c.mt>0||c.ni>1&&c.pl&&inp('nitro')){ctx.fillStyle='#38bdf8';ctx.beginPath();ctx.moveTo(-16,-5);ctx.lineTo(-32,0);ctx.lineTo(-16,5);ctx.closePath();ctx.fill();}
  ctx.fillStyle=c.c1;ctx.strokeStyle='#0f172a';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(-16,-10,32,20,5);ctx.fill();ctx.stroke();
  ctx.fillStyle=c.c2;ctx.fillRect(-4,-7,12,14);
  ctx.fillStyle='#fef08a';ctx.fillRect(14,-8,3,4);ctx.fillRect(14,4,3,4);
  ctx.restore();
}
function loop(now){
  requestAnimationFrame(loop);
  var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    raceT+=dt;
    for(var i=0;i<cars.length;i++){
      var c=cars[i],ci;
      if(c.pl)ci={th:inp('throttle'),br:inp('brake'),l:inp('left'),r:inp('right'),dr:inp('drift'),ni:inp('nitro')};
      else{var tg=CFG.wps[c.cp],d=wrapA(Math.atan2(tg[1]-c.y,tg[0]-c.x)-c.a);ci={th:1,br:0,l:d<-0.09,r:d>0.09,dr:Math.abs(d)>0.52,ni:Math.abs(d)<0.14&&c.ni>65};}
      stepCar(c,ci,dt);
    }
    var ord=cars.slice().sort(function(a,b){return b.pr-a.pr;});for(var r=0;r<ord.length;r++)ord[r].rk=r+1;
    for(var s=skids.length-1;s>=0;s--){skids[s].l-=dt;if(skids[s].l<=0)skids.splice(s,1);}
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  drawTrack();
  ctx.fillStyle='rgba(15,23,42,0.5)';for(var k=0;k<skids.length;k++)ctx.fillRect(skids[k].x-3,skids[k].y-3,6,6);
  for(var j=0;j<cars.length;j++)drawCar(cars[j]);
  // Telemetry HUD
  var pl=cars[0];
  ctx.fillStyle=CFG.pal.hudBg;ctx.strokeStyle=CFG.pal.hudBorder;ctx.lineWidth=2;
  ctx.fillRect(14,48,176,72);ctx.strokeRect(14,48,176,72);
  ctx.fillStyle=CFG.pal.accent;ctx.font='900 26px system-ui';ctx.textAlign='left';
  ctx.fillText('#'+pl.rk+'/4',26,80);
  ctx.fillStyle='#f8fafc';ctx.font='700 13px system-ui';ctx.fillText('LAP '+pl.lap+'/'+CFG.laps,102,76);
  ctx.fillText(Math.round(Math.abs(pl.sp)*0.65)+' KM/H',26,105);
  ctx.fillStyle='#1e293b';ctx.fillRect(102,94,76,10);ctx.fillStyle='#22d3ee';ctx.fillRect(102,94,76*(pl.ni/100),10);
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script>
</body>
</html>`;
}

function buildShooterGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const cfg = {
    title, seed: div.effectiveSeed, shipStyle: div.effectiveSeed % 3, enemyStyle: (div.effectiveSeed >>> 2) % 3,
    bpm: Math.max(120, div.audioDirection.targetBpm), scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    timbre: div.audioDirection.timbre, rootHz, pal, weather: div.weatherAtmosphere.particleKind, motif: div.weatherAtmosphere.backdropMotif,
    lblPlay: idLang ? 'MULAI' : 'PLAY', lblOver: idLang ? 'MISI SELESAI' : 'GAME OVER', lblRetry: idLang ? 'ULANGI' : 'RETRY',
    lblControls: idLang ? 'A/D/←/→ atau Sentuh untuk Geser & Tembak Otomatis' : 'A/D/Arrows or Drag to Move (Auto-Fire)',
    summary: `Wave-based arcade shooter in ${div.environmentTwist.biomeName}.`,
  };
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}">
<head>
<meta charset="utf-8">
<title>${escapeHtmlText(title)}</title>
<meta name="game-genre" content="Arcade Shooter">
<meta name="game-controls" content="${escapeHtmlText(cfg.lblControls)}">
<meta name="game-summary" content="${escapeHtmlText(cfg.summary)}">
<style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div class="topbar">
    <span class="badge" id="hudScore">SCORE 0 · WAVE 1 · ❤ 3</span>
    <div><button id="btnMute" type="button">🔊</button><button id="btnPause" type="button">⏸</button><button id="btnReset" type="button">↻</button></div>
  </div>
  <div class="overlay" id="ov"><div class="card">
    <h1 id="ovTitle">${escapeHtmlText(title)}</h1>
    <p id="ovSub">${escapeHtmlText(cfg.lblControls)}</p>
    <button class="playbtn" id="btnPlay" type="button">${escapeHtmlText(cfg.lblPlay)}</button>
  </div></div>
</div>
<script>(function(){
var CFG=${safeJsonForInlineScript(cfg)};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var W=540,H=760,dpr=1,mode='title',paused=false,last=0,tSec=0;
var px=270,py=650,hp=3,score=0,wave=1,fireT=0,spawnT=0,tx=270,keys={},buls=[],enes=[],spks=[];
${sharedAudioJs()}
${sharedWeatherJs()}
function resize(){dpr=Math.min(window.devicePixelRatio||1,2);var r=cv.getBoundingClientRect();cv.width=Math.max(300,Math.floor(r.width*dpr));cv.height=Math.max(300,Math.floor(r.height*dpr));}
window.addEventListener('resize',resize);resize();
function reset(){px=270;tx=270;py=650;hp=3;score=0;wave=1;buls=[];enes=[];spks=[];spawnT=0;}
cv.addEventListener('pointermove',function(e){if(e.buttons||e.pointerType==='touch'){var r=cv.getBoundingClientRect();tx=((e.clientX-r.left)/r.width)*W;}});
window.addEventListener('keydown',function(e){if(e.code==='KeyA'||e.code==='ArrowLeft')keys.l=1;if(e.code==='KeyD'||e.code==='ArrowRight')keys.r=1;});
window.addEventListener('keyup',function(e){if(e.code==='KeyA'||e.code==='ArrowLeft')keys.l=0;if(e.code==='KeyD'||e.code==='ArrowRight')keys.r=0;});
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');});
function loop(now){
  requestAnimationFrame(loop);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    if(keys.l)tx-=360*dt;if(keys.r)tx+=360*dt;tx=Math.max(36,Math.min(W-36,tx));px+=(tx-px)*Math.min(1,dt*14);
    fireT-=dt;if(fireT<=0&&buls.length<40){fireT=0.17;buls.push({x:px,y:py-22,vx:0,vy:-620});if(wave>=3){buls.push({x:px-10,y:py-16,vx:-70,vy:-600},{x:px+10,y:py-16,vx:70,vy:-600});}tone(720,0.06,'square',0.06,-220);}
    spawnT-=dt;if(spawnT<=0&&enes.length<18){spawnT=Math.max(0.32,0.95-wave*0.07);enes.push({x:46+wRnd()*(W-92),y:-28,vy:95+wave*18+wRnd()*55,hp:wave>=2&&wRnd()<0.3?2:1,r:18});}
    for(var b=buls.length-1;b>=0;b--){var bu=buls[b];bu.x+=bu.vx*dt;bu.y+=bu.vy*dt;if(bu.y<-20)buls.splice(b,1);}
    for(var e=enes.length-1;e>=0;e--){
      var en=enes[e];en.y+=en.vy*dt;en.x+=Math.sin(tSec*3+e)*36*dt;
      var hit=0;for(var b2=buls.length-1;b2>=0;b2--){var bb=buls[b2];if(Math.hypot(bb.x-en.x,bb.y-en.y)<en.r+6){buls.splice(b2,1);en.hp--;if(en.hp<=0){hit=1;score+=100;wave=1+Math.floor(score/900);noiseBurst(0.08,0.12);for(var k=0;k<6&&spks.length<40;k++)spks.push({x:en.x,y:en.y,vx:(wRnd()-0.5)*200,vy:(wRnd()-0.5)*200,l:0.35});}break;}}
      if(hit){enes.splice(e,1);continue;}
      if(Math.hypot(en.x-px,en.y-py)<en.r+18){enes.splice(e,1);hp--;noiseBurst(0.18,0.2);if(hp<=0){mode='over';stopBgm();document.getElementById('ovTitle').textContent=CFG.lblOver;document.getElementById('ovSub').textContent='SCORE '+score+' · WAVE '+wave;document.getElementById('btnPlay').textContent=CFG.lblRetry;document.getElementById('ov').classList.remove('hidden');}}
      else if(en.y>H+40)enes.splice(e,1);
    }
    for(var s=spks.length-1;s>=0;s--){var sp=spks[s];sp.x+=sp.vx*dt;sp.y+=sp.vy*dt;sp.l-=dt;if(sp.l<=0)spks.splice(s,1);}
    document.getElementById('hudScore').textContent='SCORE '+score+' · WAVE '+wave+' · ❤ '+hp;
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  ctx.fillStyle=CFG.pal.accent;for(var i=0;i<buls.length;i++)ctx.fillRect(buls[i].x-3,buls[i].y-10,6,18);
  for(var j=0;j<enes.length;j++){var ee=enes[j];ctx.fillStyle=ee.hp>1?'#f97316':CFG.pal.secondary;ctx.beginPath();if(CFG.enemyStyle===1){ctx.moveTo(ee.x,ee.y+ee.r);ctx.lineTo(ee.x-ee.r,ee.y);ctx.lineTo(ee.x-ee.r*0.5,ee.y-ee.r);ctx.lineTo(ee.x+ee.r*0.5,ee.y-ee.r);ctx.lineTo(ee.x+ee.r,ee.y);}else if(CFG.enemyStyle===2){ctx.arc(ee.x,ee.y,ee.r*0.9,0,6.283);}else{ctx.moveTo(ee.x,ee.y+ee.r);ctx.lineTo(ee.x-ee.r,ee.y-ee.r);ctx.lineTo(ee.x+ee.r,ee.y-ee.r);}ctx.closePath();ctx.fill();}
  ctx.fillStyle=CFG.pal.primary;ctx.beginPath();if(CFG.shipStyle===1){ctx.moveTo(px,py-26);ctx.lineTo(px-10,py+4);ctx.lineTo(px-26,py+18);ctx.lineTo(px-8,py+14);ctx.lineTo(px,py+20);ctx.lineTo(px+8,py+14);ctx.lineTo(px+26,py+18);ctx.lineTo(px+10,py+4);}else if(CFG.shipStyle===2){ctx.moveTo(px,py-28);ctx.lineTo(px-22,py);ctx.lineTo(px,py+20);ctx.lineTo(px+22,py);}else{ctx.moveTo(px,py-26);ctx.lineTo(px-22,py+18);ctx.lineTo(px,py+8);ctx.lineTo(px+22,py+18);}ctx.closePath();ctx.fill();
  ctx.fillStyle=CFG.pal.accent;for(var q=0;q<spks.length;q++)ctx.fillRect(spks[q].x-3,spks[q].y-3,6,6);
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script>
</body>
</html>`;
}

function buildPuzzleGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const gemPaletteCandidates = [
    div.hudStyle.primaryHex,
    div.hudStyle.secondaryHex,
    div.harmonicTriad.accentHex,
    div.harmonicTriad.glowHex,
    pal.particle,
    '#f43f5e', '#f59e0b', '#10b981', '#38bdf8', '#a855f7',
  ];
  const gemColors: string[] = [];
  for (const hex of gemPaletteCandidates) {
    if (!gemColors.includes(hex) && gemColors.length < 5) gemColors.push(hex);
  }
  const cfg = {
    title, seed: div.effectiveSeed, weather: div.weatherAtmosphere.particleKind, motif: div.weatherAtmosphere.backdropMotif,
    gemColors, gemShape: div.effectiveSeed % 3,
    bpm: Math.min(112, div.audioDirection.targetBpm), scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    timbre: div.audioDirection.timbre, rootHz, pal,
    lblPlay: idLang ? 'MULAI' : 'PLAY', lblOver: idLang ? 'SELESAI!' : 'OUT OF MOVES', lblRetry: idLang ? 'MAIN LAGI' : 'PLAY AGAIN',
    lblControls: idLang ? 'Ketuk 2 permata bersebelahan untuk menukar & cocokkan 3+' : 'Tap 2 adjacent gems to swap & match 3+',
    summary: `Match-3 cascade puzzle set in ${div.environmentTwist.biomeName}.`,
  };
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}">
<head>
<meta charset="utf-8">
<title>${escapeHtmlText(title)}</title>
<meta name="game-genre" content="Match-3 Puzzle">
<meta name="game-controls" content="${escapeHtmlText(cfg.lblControls)}">
<meta name="game-summary" content="${escapeHtmlText(cfg.summary)}">
<style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div class="topbar">
    <span class="badge" id="hud">SCORE 0 · MOVES 24</span>
    <div><button id="btnMute" type="button">🔊</button><button id="btnReset" type="button">↻</button></div>
  </div>
  <div class="overlay" id="ov"><div class="card">
    <h1 id="ovTitle">${escapeHtmlText(title)}</h1>
    <p id="ovSub">${escapeHtmlText(cfg.lblControls)}</p>
    <button class="playbtn" id="btnPlay" type="button">${escapeHtmlText(cfg.lblPlay)}</button>
  </div></div>
</div>
<script>(function(){
var CFG=${safeJsonForInlineScript(cfg)};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var N=7,COLS=CFG.gemColors;
var grid=[],sel=null,score=0,moves=24,mode='title',paused=false,dpr=1,W=540,H=700,bx=48,by=110,cs=64,tSec=0,last=0;
${sharedAudioJs()}
${sharedWeatherJs()}
function rc(){return Math.floor(wRnd()*COLS.length);}
function init(){score=0;moves=24;sel=null;grid=[];for(var y=0;y<N;y++){var row=[];for(var x=0;x<N;x++)row.push(rc());grid.push(row);}resolve(false);}
function findM(){
  var m=[];for(var y=0;y<N;y++){for(var x=0;x<N-2;x++){var c=grid[y][x];if(c>=0&&c===grid[y][x+1]&&c===grid[y][x+2])m.push([x,y],[x+1,y],[x+2,y]);}}
  for(var x2=0;x2<N;x2++){for(var y2=0;y2<N-2;y2++){var c2=grid[y2][x2];if(c2>=0&&c2===grid[y2+1][x2]&&c2===grid[y2+2][x2])m.push([x2,y2],[x2,y2+1],[x2,y2+2]);}}
  return m;
}
function resolve(scoreIt){
  var guard=0;while(guard++<16){
    var m=findM();if(!m.length)break;
    for(var i=0;i<m.length;i++){var p=m[i];if(grid[p[1]][p[0]]>=0){grid[p[1]][p[0]]=-1;if(scoreIt)score+=25;}}
    if(scoreIt)tone(440+guard*90,0.12,'triangle',0.12,120);
    for(var x=0;x<N;x++){for(var y=N-1;y>=0;y--){if(grid[y][x]===-1){for(var yy=y-1;yy>=0;yy--){if(grid[yy][x]!==-1){grid[y][x]=grid[yy][x];grid[yy][x]=-1;break;}}if(grid[y][x]===-1)grid[y][x]=rc();}}}
  }
  document.getElementById('hud').textContent='SCORE '+score+' · MOVES '+moves;
}
function resize(){dpr=Math.min(window.devicePixelRatio||1,2);var r=cv.getBoundingClientRect();cv.width=Math.max(300,Math.floor(r.width*dpr));cv.height=Math.max(300,Math.floor(r.height*dpr));}
window.addEventListener('resize',resize);resize();init();
cv.addEventListener('pointerdown',function(e){
  if(mode!=='play')return;unlockAudio();
  var r=cv.getBoundingClientRect(),sx=(e.clientX-r.left)/r.width*W,sy=(e.clientY-r.top)/r.height*H;
  var gx=Math.floor((sx-bx)/cs),gy=Math.floor((sy-by)/cs);if(gx<0||gy<0||gx>=N||gy>=N)return;
  if(!sel){sel=[gx,gy];tone(320,0.05,'sine',0.07,40);return;}
  if(Math.abs(sel[0]-gx)+Math.abs(sel[1]-gy)===1){
    var t=grid[gy][gx];grid[gy][gx]=grid[sel[1]][sel[0]];grid[sel[1]][sel[0]]=t;
    if(findM().length){moves--;resolve(true);if(moves<=0){mode='over';stopBgm();document.getElementById('ovTitle').textContent=CFG.lblOver;document.getElementById('ovSub').textContent='SCORE '+score;document.getElementById('btnPlay').textContent=CFG.lblRetry;document.getElementById('ov').classList.remove('hidden');}}
    else{grid[sel[1]][sel[0]]=grid[gy][gx];grid[gy][gx]=t;tone(160,0.09,'sawtooth',0.09,-50);}
  }
  sel=null;
});
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();init();mode='play';document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();init();mode='play';document.getElementById('ov').classList.add('hidden');});
function draw(now){
  requestAnimationFrame(draw);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  ctx.fillStyle='rgba(8,12,24,0.72)';ctx.strokeStyle=CFG.pal.hudBorder;ctx.lineWidth=3;ctx.fillRect(bx-10,by-10,N*cs+20,N*cs+20);ctx.strokeRect(bx-10,by-10,N*cs+20,N*cs+20);
  for(var y=0;y<N;y++){for(var x=0;x<N;x++){
    var cx=bx+x*cs+cs/2,cy=by+y*cs+cs/2,c=COLS[grid[y][x]]||'#fff';
    ctx.fillStyle=c;ctx.beginPath();
    if(CFG.gemShape===1){ctx.moveTo(cx,cy-cs*0.38);ctx.lineTo(cx+cs*0.38,cy);ctx.lineTo(cx,cy+cs*0.38);ctx.lineTo(cx-cs*0.38,cy);ctx.closePath();}
    else if(CFG.gemShape===2){ctx.arc(cx,cy,cs*0.36,0,6.283);}
    else{ctx.roundRect(bx+x*cs+6,by+y*cs+6,cs-12,cs-12,12);}
    ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.3)';ctx.beginPath();ctx.arc(cx-7,cy-7,7,0,6.283);ctx.fill();
    if(sel&&sel[0]===x&&sel[1]===y){ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.strokeRect(bx+x*cs+3,by+y*cs+3,cs-6,cs-6);}
  }}
  ctx.restore();
}
requestAnimationFrame(draw);
})();</script>
</body>
</html>`;
}

function buildPlatformerGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  genre: SupportedBlueprintGenre,
  idLang: boolean,
  rootHz: number,
): string {
  const cfg = {
    title, seed: div.effectiveSeed, bpm: div.audioDirection.targetBpm, scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    timbre: div.audioDirection.timbre, rootHz, pal, weather: div.weatherAtmosphere.particleKind, motif: div.weatherAtmosphere.backdropMotif,
    jumpMult: div.movementStyle.jumpMultiplier, speedMult: div.movementStyle.speedMultiplier,
    lblPlay: idLang ? 'MAIN' : 'PLAY', lblWin: idLang ? 'MENANG!' : 'STAGE CLEAR!', lblLose: idLang ? 'COBA LAGI' : 'GAME OVER',
    lblControls: idLang ? 'A/D Gerak · W/Spasi Lompat · J Tebas' : 'A/D Move · W/Space Jump · J Slash',
    genreLabel: genre === 'action_rpg' ? 'Action RPG' : genre === 'stealth' ? 'Stealth Action' : 'Platformer Action',
    summary: `${genre} game in ${div.environmentTwist.biomeName} (${div.levelLayout.label}).`,
  };
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}">
<head>
<meta charset="utf-8">
<title>${escapeHtmlText(title)}</title>
<meta name="game-genre" content="${escapeHtmlText(cfg.genreLabel)}">
<meta name="game-controls" content="${escapeHtmlText(cfg.lblControls)}">
<meta name="game-summary" content="${escapeHtmlText(cfg.summary)}">
<style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div class="topbar">
    <span class="badge" id="hud">💎 0/5 · ❤ 3</span>
    <div><button id="btnMute" type="button">🔊</button><button id="btnPause" type="button">⏸</button><button id="btnReset" type="button">↻</button></div>
  </div>
  <div class="overlay" id="ov"><div class="card">
    <h1 id="ovTitle">${escapeHtmlText(title)}</h1>
    <p id="ovSub">${escapeHtmlText(cfg.lblControls)}</p>
    <p style="font-size:11px;opacity:.8">${escapeHtmlText(div.levelLayout.label)} · ${escapeHtmlText(div.weatherAtmosphere.label)}</p>
    <button class="playbtn" id="btnPlay" type="button">${escapeHtmlText(cfg.lblPlay)}</button>
  </div></div>
  <div class="touchbar">
    <div class="tgrp"><button class="tbtn" data-k="left" type="button">◀</button><button class="tbtn" data-k="right" type="button">▶</button></div>
    <div class="tgrp"><button class="tbtn" data-k="atk" type="button">⚔</button><button class="tbtn" data-k="jump" type="button">▲</button></div>
  </div>
</div>
<script>(function(){
var CFG=${safeJsonForInlineScript(cfg)};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var W=960,H=540,dpr=1,mode='title',paused=false,last=0,tSec=0,keys={},touch={};
var pl,plats=[],gems=[],foes=[],atkT=0,got=0;
${sharedAudioJs()}
${sharedWeatherJs()}
function reset(){
  got=0;atkT=0;pl={x:80,y:360,vx:0,vy:0,fc:1,hp:3,og:0,coy:0,inv:0};
  var lv=((CFG.seed>>>0)%3);
  if(lv===1){
    plats=[[0,450,960,90],[140,375,160,24],[360,315,170,24],[580,255,150,24],[770,195,150,24]];
    gems=[[220,335,1],[445,275,1],[655,215,1],[845,155,1],[640,405,1]];
    foes=[[440,287,365,520,1,1],[560,422,320,820,1,1]];
  }else if(lv===2){
    plats=[[0,450,960,90],[150,360,150,24],[400,260,160,24],[660,350,160,24],[250,210,130,24]];
    gems=[[225,320,1],[315,170,1],[480,220,1],[740,310,1],[880,405,1]];
    foes=[[480,232,405,550,1,1],[720,322,665,810,1,1]];
  }else{
    plats=[[0,450,960,90],[170,360,150,24],[390,290,170,24],[640,220,160,24],[680,365,180,24]];
    gems=[[235,320,1],[470,250,1],[710,180,1],[760,325,1],[880,405,1]];
    foes=[[450,262,390,540,1,1],[520,422,300,760,1,1]];
  }
}
reset();
function resize(){dpr=Math.min(window.devicePixelRatio||1,2);var r=cv.getBoundingClientRect();cv.width=Math.max(320,Math.floor(r.width*dpr));cv.height=Math.max(200,Math.floor(r.height*dpr));}
window.addEventListener('resize',resize);resize();
function inp(k){return !!(keys[k]||touch[k]);}
window.addEventListener('keydown',function(e){var c=e.code;if(c==='KeyA'||c==='ArrowLeft')keys.left=1;if(c==='KeyD'||c==='ArrowRight')keys.right=1;if(c==='KeyW'||c==='ArrowUp'||c==='Space')keys.jump=1;if(c==='KeyJ'||c==='KeyK')keys.atk=1;});
window.addEventListener('keyup',function(e){var c=e.code;if(c==='KeyA'||c==='ArrowLeft')keys.left=0;if(c==='KeyD'||c==='ArrowRight')keys.right=0;if(c==='KeyW'||c==='ArrowUp'||c==='Space')keys.jump=0;if(c==='KeyJ'||c==='KeyK')keys.atk=0;});
var tbtns=document.querySelectorAll('.tbtn');
for(var i=0;i<tbtns.length;i++){(function(b){var k=b.getAttribute('data-k');b.addEventListener('pointerdown',function(e){e.preventDefault();unlockAudio();touch[k]=1;});var up=function(){touch[k]=0;};b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('pointerleave',up);})(tbtns[i]);}
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');});
function loop(now){
  requestAnimationFrame(loop);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    var mx=(inp('right')?1:0)-(inp('left')?1:0);if(mx)pl.fc=mx;
    pl.vx=mx*260*CFG.speedMult;if(pl.og)pl.coy=0.12;else pl.coy=Math.max(0,pl.coy-dt);
    if(inp('jump')&&pl.coy>0){pl.vy=-540*CFG.jumpMult;pl.coy=0;pl.og=0;tone(320,0.12,'triangle',0.09,180);}
    if(inp('atk')&&atkT<=0){atkT=0.28;tone(680,0.08,'sawtooth',0.09,-320);}
    atkT=Math.max(0,atkT-dt);pl.inv=Math.max(0,pl.inv-dt);
    pl.vy+=1280*dt;pl.x=Math.max(20,Math.min(W-20,pl.x+pl.vx*dt));pl.y+=pl.vy*dt;pl.og=0;
    for(var p=0;p<plats.length;p++){var plf=plats[p];if(pl.x+14>plf[0]&&pl.x-14<plf[0]+plf[2]&&pl.y+22>=plf[1]&&pl.y+22-pl.vy*dt<=plf[1]+16&&pl.vy>=0){pl.y=plf[1]-22;pl.vy=0;pl.og=1;}}
    for(var g=0;g<gems.length;g++){var gm=gems[g];if(gm[2]&&Math.hypot(pl.x-gm[0],pl.y-gm[1])<30){gm[2]=0;got++;tone(880,0.14,'sine',0.12,260);if(got===gems.length){mode='over';stopBgm();document.getElementById('ovTitle').textContent=CFG.lblWin;document.getElementById('ovSub').textContent='5/5 Shards Collected';document.getElementById('btnPlay').textContent=CFG.lblPlay;document.getElementById('ov').classList.remove('hidden');}}}
    for(var f=0;f<foes.length;f++){var fe=foes[f];if(!fe[5])continue;fe[0]+=fe[4]*90*dt;if(fe[0]<fe[2]||fe[0]>fe[3])fe[4]*=-1;if(atkT>0.1&&Math.hypot(pl.x+pl.fc*34-fe[0],pl.y-fe[1])<38){fe[5]=0;noiseBurst(0.1,0.14);continue;}if(pl.inv<=0&&Math.hypot(pl.x-fe[0],pl.y-fe[1])<28){pl.hp--;pl.inv=1;pl.vy=-260;noiseBurst(0.14,0.18);if(pl.hp<=0){mode='over';stopBgm();document.getElementById('ovTitle').textContent=CFG.lblLose;document.getElementById('btnPlay').textContent=CFG.lblPlay;document.getElementById('ov').classList.remove('hidden');}}}
    document.getElementById('hud').textContent='💎 '+got+'/'+gems.length+' · ❤ '+pl.hp;
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  for(var i=0;i<plats.length;i++){var q=plats[i];ctx.fillStyle=CFG.pal.ground;ctx.fillRect(q[0],q[1],q[2],q[3]);ctx.fillStyle=CFG.pal.groundEdge;ctx.fillRect(q[0],q[1],q[2],5);}
  for(var j=0;j<gems.length;j++){var g2=gems[j];if(!g2[2])continue;ctx.fillStyle=CFG.pal.accent;ctx.beginPath();ctx.moveTo(g2[0],g2[1]-12);ctx.lineTo(g2[0]+10,g2[1]);ctx.lineTo(g2[0],g2[1]+12);ctx.lineTo(g2[0]-10,g2[1]);ctx.closePath();ctx.fill();}
  for(var k=0;k<foes.length;k++){var f2=foes[k];if(!f2[5])continue;ctx.fillStyle=CFG.pal.secondary;ctx.beginPath();ctx.arc(f2[0],f2[1],18,0,6.283);ctx.fill();}
  ctx.fillStyle=CFG.pal.primary;ctx.beginPath();ctx.roundRect(pl.x-14,pl.y-22,28,44,8);ctx.fill();
  if(atkT>0.08){ctx.strokeStyle=CFG.pal.accent;ctx.lineWidth=8;ctx.beginPath();ctx.arc(pl.x+pl.fc*22,pl.y-4,32,-0.8,0.8);ctx.stroke();}
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script>
</body>
</html>`;
}

function buildRhythmGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const bpm = Math.max(96, Math.min(156, div.audioDirection.targetBpm));
  const cfg = safeJsonForInlineScript({
    pal, seed: div.effectiveSeed, bpm, rootHz,
    scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    timbre: div.audioDirection.timbre,
    weather: div.weatherAtmosphere.particleKind,
    motif: div.weatherAtmosphere.backdropMotif,
    lblStart: idLang ? 'MULAI' : 'START',
    lblEnd: idLang ? 'SELESAI!' : 'FINISHED!',
    lblSub: idLang ? 'Ketuk 4 jalur tepat saat nada melewati garis' : 'Tap the 4 lanes when notes cross the hit line',
  });
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><title>${escapeHtmlText(title)}</title><meta name="game-genre" content="Rhythm Beat Highway"><meta name="game-controls" content="${idLang ? 'D/F/J/K atau ketuk jalur bawah' : 'D/F/J/K or tap bottom lane pads'}"><meta name="game-summary" content="${idLang ? 'Ketuk not tepat di garis ritme untuk combo dan skor tertinggi' : 'Hit falling notes cleanly on the judge line to build combos'}"><style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style></head>
<body><div id="wrap"><canvas id="c"></canvas>
<div class="topbar"><span class="badge" id="hud">SCORE 0 · COMBO 0</span><div class="tgrp"><button id="btnMute" aria-label="Mute">🔊</button><button id="btnPause" aria-label="Pause">⏸</button><button id="btnReset" aria-label="Reset">↻</button></div></div>
<div class="overlay" id="ov"><div class="card"><h1>${escapeHtmlText(title)}</h1><p>${idLang ? 'Game Ritme 4 Jalur · D/F/J/K atau tombol layar' : '4-Lane Rhythm Highway · D/F/J/K or tap pads'}</p><p>${bpm} BPM · ${escapeHtmlText(div.audioDirection.scaleHint)}</p><button class="playbtn" id="btnPlay">${idLang ? 'MULAI' : 'START'}</button></div></div>
<div class="touchbar" style="justify-content:center;gap:8px"><div class="tgrp" style="width:100%;max-width:440px;justify-content:space-between">
<button class="tbtn" style="flex:1" data-l="0">D</button><button class="tbtn" style="flex:1" data-l="1">F</button><button class="tbtn" style="flex:1" data-l="2">J</button><button class="tbtn" style="flex:1" data-l="3">K</button>
</div></div></div>
<script>(function(){
var CFG=${cfg};${sharedAudioJs()}${sharedWeatherJs()}
var cv=document.getElementById('c'),ctx=cv.getContext('2d'),W=480,H=720,dpr=1;
function resize(){dpr=Math.min(window.devicePixelRatio||1,1.5);var r=cv.getBoundingClientRect();cv.width=Math.max(300,Math.floor(r.width*dpr));cv.height=Math.max(300,Math.floor(r.height*dpr));}
resize();window.addEventListener('resize',resize);
var mode='title',paused=false,notes=[],score=0,combo=0,maxCombo=0,hits=0,misses=0,judge='',judgeT=0,songT=0,songLen=32,last=0,flash=[0,0,0,0],tSec=0;
var laneCols=[CFG.pal.primary,CFG.pal.accent,CFG.pal.secondary,'#34d399'];
function buildChart(){
  notes=[];var beat=60/CFG.bpm,t=1.2,idx=0,cs=((CFG.seed>>>0)||1);
  function cRnd(){cs=(cs+0x6d2b79f5)>>>0;var z=Math.imul(cs^(cs>>>15),1|cs);z=(z+Math.imul(z^(z>>>7),61|z))^z;return((z^(z>>>14))>>>0)/4294967296;}
  while(t<songLen-1){
    var lane=Math.floor(cRnd()*4);
    notes.push({lane:lane,t:t,hit:false,miss:false});
    if(cRnd()<0.18)notes.push({lane:(lane+1+Math.floor(cRnd()*2))%4,t:t,hit:false,miss:false});
    t+=beat*(cRnd()<0.22?0.5:cRnd()<0.5?0.75:1);idx++;
  }
}
function reset(){score=0;combo=0;maxCombo=0;hits=0;misses=0;judge='';judgeT=0;songT=0;buildChart();}
function hitLane(l){
  if(mode!=='play'||paused)return;unlockAudio();flash[l]=1;
  var best=null,bestD=999;
  for(var i=0;i<notes.length;i++){var n=notes[i];if(n.lane===l&&!n.hit&&!n.miss){var d=Math.abs(n.t-songT);if(d<bestD){bestD=d;best=n;}}}
  if(best&&bestD<=0.22){
    best.hit=true;hits++;combo++;if(combo>maxCombo)maxCombo=combo;
    var pts=bestD<=0.07?300:bestD<=0.14?180:100;
    judge=bestD<=0.07?'PERFECT!':bestD<=0.14?'GREAT!':'GOOD';judgeT=0.45;
    score+=pts*(1+Math.floor(combo/10)*0.25);
    var hz=CFG.rootHz*Math.pow(2,CFG.scale[l%CFG.scale.length]/12)*2;
    tone(hz,0.14,'triangle',0.14,0);
  }else{combo=0;judge='MISS';judgeT=0.3;tone(130,0.08,'sawtooth',0.06,-30);}
}
var keyMap={d:0,f:1,j:2,k:3,arrowleft:0,arrowdown:1,arrowup:2,arrowright:3};
window.addEventListener('keydown',function(e){var l=keyMap[e.key.toLowerCase()];if(l!==undefined&&!e.repeat){e.preventDefault();hitLane(l);}});
var lbtns=document.querySelectorAll('[data-l]');
for(var i=0;i<lbtns.length;i++){(function(b){var l=Number(b.getAttribute('data-l'));b.addEventListener('pointerdown',function(e){e.preventDefault();hitLane(l);});})(lbtns[i]);}
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
function loop(now){
  requestAnimationFrame(loop);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    songT+=dt;judgeT=Math.max(0,judgeT-dt);
    for(var f=0;f<4;f++)flash[f]=Math.max(0,flash[f]-dt*5);
    for(var i=0;i<notes.length;i++){var n=notes[i];if(!n.hit&&!n.miss&&songT-n.t>0.24){n.miss=true;misses++;combo=0;judge='MISS';judgeT=0.3;}}
    document.getElementById('hud').textContent='SCORE '+Math.round(score)+' · COMBO '+combo+' · '+Math.max(0,Math.ceil(songLen-songT))+'s';
    if(songT>=songLen){mode='over';stopBgm();document.getElementById('ovTitle')&&(document.getElementById('ovTitle').textContent=CFG.lblEnd);var ov=document.getElementById('ov');ov.querySelector('h1').textContent=CFG.lblEnd;ov.querySelector('p').textContent='Score '+Math.round(score)+' · Max Combo '+maxCombo+' · Hits '+hits+' / Miss '+misses;ov.classList.remove('hidden');}
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  var left=44,tw=W-88,lw=tw/4,hitY=H-148;
  ctx.fillStyle='rgba(8,12,24,0.82)';ctx.fillRect(left,0,tw,H);
  for(var l=0;l<4;l++){
    var lx=left+l*lw;
    ctx.strokeStyle='rgba(255,255,255,0.16)';ctx.lineWidth=2;ctx.strokeRect(lx,0,lw,H);
    if(flash[l]>0){ctx.fillStyle=laneCols[l];ctx.globalAlpha=flash[l]*0.32;ctx.fillRect(lx,0,lw,H);ctx.globalAlpha=1;}
    ctx.strokeStyle=laneCols[l];ctx.lineWidth=4;ctx.beginPath();ctx.roundRect(lx+8,hitY-16,lw-16,32,10);ctx.stroke();
  }
  for(var j=0;j<notes.length;j++){
    var nt=notes[j];if(nt.hit||nt.miss)continue;
    var ny=hitY-(nt.t-songT)*420;
    if(ny<-40||ny>H+40)continue;
    ctx.fillStyle=laneCols[nt.lane];ctx.beginPath();ctx.roundRect(left+nt.lane*lw+10,ny-12,lw-20,24,8);ctx.fill();
    ctx.fillStyle='#fff';ctx.fillRect(left+nt.lane*lw+16,ny-4,lw-32,6);
  }
  if(judgeT>0){ctx.fillStyle=judge==='MISS'?'#fb7185':CFG.pal.accent;ctx.font='900 30px system-ui';ctx.textAlign='center';ctx.fillText(judge,W/2,hitY-70);}
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script></body></html>`;
}

function buildTowerDefenseGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const cfg = safeJsonForInlineScript({
    pal, seed: div.effectiveSeed, rootHz,
    scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    bpm: div.audioDirection.targetBpm,
    timbre: div.audioDirection.timbre,
    weather: div.weatherAtmosphere.particleKind,
    motif: div.weatherAtmosphere.backdropMotif,
    lblOver: idLang ? 'MARKAS JATUH!' : 'BASE FALLEN!',
    lblWin: idLang ? 'MENANG!' : 'VICTORY!',
  });
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><title>${escapeHtmlText(title)}</title><meta name="game-genre" content="Tower Defense"><meta name="game-controls" content="${idLang ? 'Ketuk petak di luar jalur untuk membangun menara' : 'Tap off-path tiles to deploy Archer, Cannon, or Frost towers'}"><meta name="game-summary" content="${idLang ? 'Lindungi inti kuil dari gelombang musuh dengan strategi menara' : 'Hold the winding lane against escalating enemy waves'}"><style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style></head>
<body><div id="wrap"><canvas id="c"></canvas>
<div class="topbar"><span class="badge" id="hud">GOLD 120 · HP 10 · W1/5</span><div class="tgrp"><button id="btnMute">🔊</button><button id="btnPause">⏸</button><button id="btnReset">↻</button></div></div>
<div class="overlay" id="ov"><div class="card"><h1>${escapeHtmlText(title)}</h1><p>${idLang ? 'Ketuk petak di luar jalur untuk membangun menara (40 Emas)' : 'Tap off-path tiles to build defense towers (40 Gold)'}</p><button class="playbtn" id="btnPlay">${idLang ? 'MULAI' : 'START'}</button></div></div>
</div>
<script>(function(){
var CFG=${cfg};${sharedAudioJs()}${sharedWeatherJs()}
var cv=document.getElementById('c'),ctx=cv.getContext('2d'),COLS=12,ROWS=7,W=960,H=560,TW=W/COLS,TH=H/ROWS,dpr=1;
function resize(){dpr=Math.min(window.devicePixelRatio||1,1.5);var r=cv.getBoundingClientRect();cv.width=Math.max(320,Math.floor(r.width*dpr));cv.height=Math.max(240,Math.floor(r.height*dpr));}
resize();window.addEventListener('resize',resize);
var TD_PATHS=[
  [[0,1],[3,1],[3,5],[7,5],[7,2],[11,2]],
  [[0,5],[2,5],[2,1],[6,1],[6,5],[9,5],[9,2],[11,2]],
  [[0,3],[4,3],[4,1],[8,1],[8,5],[11,5]]
];
var path=TD_PATHS[(CFG.seed>>>0)%TD_PATHS.length];
function isPath(c,r){
  for(var i=0;i<path.length-1;i++){var a=path[i],b=path[i+1];if(c>=Math.min(a[0],b[0])&&c<=Math.max(a[0],b[0])&&r>=Math.min(a[1],b[1])&&r<=Math.max(a[1],b[1]))return true;}
  return false;
}
var mode='title',paused=false,gold=120,hp=10,wave=1,maxWaves=5,spawnT=0,toSpawn=0,towers=[],enemies=[],shots=[],last=0,tSec=0;
function reset(){gold=120;hp=10;wave=1;spawnT=0.8;toSpawn=6;towers=[];enemies=[];shots=[];}
function spawnEnemy(){enemies.push({x:-20,y:path[0][1]*TH+TH/2,seg:0,hp:35+wave*26,max:35+wave*26,spd:66+wave*10});}
cv.addEventListener('pointerdown',function(e){
  if(mode!=='play'||paused)return;unlockAudio();
  var r=cv.getBoundingClientRect(),cx=Math.floor(((e.clientX-r.left)/r.width)*COLS),cy=Math.floor(((e.clientY-r.top)/r.height)*ROWS);
  if(cx<0||cx>=COLS||cy<0||cy>=ROWS||isPath(cx,cy))return;
  if(towers.some(function(t){return t.c===cx&&t.r===cy;}))return;
  if(gold<40)return;gold-=40;
  var kind=towers.length%3===1?'cannon':towers.length%3===2?'frost':'archer';
  towers.push({c:cx,r:cy,x:cx*TW+TW/2,y:cy*TH+TH/2,cd:0,kind:kind,range:kind==='cannon'?170:kind==='frost'?145:195});
  tone(520,0.09,'triangle',0.12,180);
});
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
function loop(now){
  requestAnimationFrame(loop);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    if(toSpawn>0){spawnT-=dt;if(spawnT<=0){spawnEnemy();toSpawn--;spawnT=0.9;}}
    else if(enemies.length===0){
      if(wave>=maxWaves){mode='over';stopBgm();var ov=document.getElementById('ov');ov.querySelector('h1').textContent=CFG.lblWin;ov.querySelector('p').textContent='Gold '+gold+' · HP '+hp;ov.classList.remove('hidden');}
      else{wave++;gold+=45;toSpawn=5+wave*2;spawnT=1.2;tone(740,0.16,'sine',0.12,240);}
    }
    for(var e=enemies.length-1;e>=0;e--){
      var en=enemies[e],tgt=path[en.seg+1];
      if(!tgt){enemies.splice(e,1);hp--;noiseBurst(0.12,0.18);if(hp<=0){mode='over';stopBgm();var o=document.getElementById('ov');o.querySelector('h1').textContent=CFG.lblOver;o.classList.remove('hidden');}continue;}
      var tx=tgt[0]*TW+TW/2,ty=tgt[1]*TH+TH/2,dx=tx-en.x,dy=ty-en.y,d=Math.hypot(dx,dy);
      var sp=(en.slow>0?en.spd*0.55:en.spd)*dt;if(en.slow>0)en.slow-=dt;
      if(d<sp){en.x=tx;en.y=ty;en.seg++;}else{en.x+=dx/d*sp;en.y+=dy/d*sp;}
    }
    for(var t=0;t<towers.length;t++){
      var tw=towers[t];tw.cd-=dt;if(tw.cd>0)continue;
      var target=null,bestD=tw.range;
      for(var k=0;k<enemies.length;k++){var dd=Math.hypot(enemies[k].x-tw.x,enemies[k].y-tw.y);if(dd<bestD){bestD=dd;target=enemies[k];}}
      if(target){
        tw.cd=tw.kind==='cannon'?1.05:tw.kind==='frost'?0.7:0.48;
        shots.push({x:tw.x,y:tw.y,t:target,dmg:tw.kind==='cannon'?34:tw.kind==='frost'?14:18,kind:tw.kind,spd:420});
        tone(tw.kind==='cannon'?180:640,0.05,'square',0.06,-60);
      }
    }
    for(var s=shots.length-1;s>=0;s--){
      var sh=shots[s],dd2=Math.hypot(sh.t.x-sh.x,sh.t.y-sh.y);
      if(sh.t.hp<=0||enemies.indexOf(sh.t)===-1){shots.splice(s,1);continue;}
      if(dd2<16){
        sh.t.hp-=sh.dmg;if(sh.kind==='frost')sh.t.slow=1.6;
        if(sh.t.hp<=0){gold+=14;var idx=enemies.indexOf(sh.t);if(idx>=0)enemies.splice(idx,1);noiseBurst(0.05,0.08);}
        shots.splice(s,1);
      }else{sh.x+=(sh.t.x-sh.x)/dd2*sh.spd*dt;sh.y+=(sh.t.y-sh.y)/dd2*sh.spd*dt;}
    }
    document.getElementById('hud').textContent='GOLD '+gold+' · HP '+hp+' · W'+wave+'/'+maxWaves;
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  for(var r=0;r<ROWS;r++)for(var c=0;c<COLS;c++){
    ctx.fillStyle=isPath(c,r)?CFG.pal.ground:'rgba(15,23,42,0.52)';
    ctx.fillRect(c*TW+1,r*TH+1,TW-2,TH-2);
    if(isPath(c,r)){ctx.strokeStyle=CFG.pal.groundEdge;ctx.globalAlpha=0.35;ctx.strokeRect(c*TW+4,r*TH+4,TW-8,TH-8);ctx.globalAlpha=1;}
  }
  for(var i=0;i<towers.length;i++){
    var tw2=towers[i];
    ctx.fillStyle=tw2.kind==='cannon'?CFG.pal.secondary:tw2.kind==='frost'?'#38bdf8':CFG.pal.primary;
    ctx.beginPath();ctx.arc(tw2.x,tw2.y,22,0,6.283);ctx.fill();
    ctx.strokeStyle=CFG.pal.accent;ctx.lineWidth=3;ctx.stroke();
  }
  for(var j=0;j<enemies.length;j++){
    var ee=enemies[j];
    ctx.fillStyle=ee.slow>0?'#7dd3fc':'#fb7185';ctx.beginPath();ctx.arc(ee.x,ee.y,15,0,6.283);ctx.fill();
    ctx.fillStyle='#0f172a';ctx.fillRect(ee.x-16,ee.y-24,32,5);
    ctx.fillStyle='#4ade80';ctx.fillRect(ee.x-16,ee.y-24,32*Math.max(0,ee.hp/ee.max),5);
  }
  for(var m=0;m<shots.length;m++){ctx.fillStyle=shots[m].kind==='frost'?'#bae6fd':CFG.pal.accent;ctx.beginPath();ctx.arc(shots[m].x,shots[m].y,5,0,6.283);ctx.fill();}
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script></body></html>`;
}

function buildStealthGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const cfg = safeJsonForInlineScript({
    pal, seed: div.effectiveSeed, rootHz,
    scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    bpm: Math.max(76, div.audioDirection.targetBpm - 18),
    timbre: div.audioDirection.timbre,
    weather: div.weatherAtmosphere.particleKind,
    motif: div.weatherAtmosphere.backdropMotif,
    speedMult: div.movementStyle.speedMultiplier,
    lblCaught: idLang ? 'TERTANGKAP!' : 'SPOTTED!',
    lblWin: idLang ? 'MISI SUKSES!' : 'ESCAPED!',
  });
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><title>${escapeHtmlText(title)}</title><meta name="game-genre" content="Stealth Infiltration"><meta name="game-controls" content="${idLang ? 'WASD/Panah gerak · Spasi/Dash melewati penjaga' : 'WASD/Arrows move · Space/Dash to slip past guard cones'}"><meta name="game-summary" content="${idLang ? 'Ambil kartu akses dan capai pintu keluar tanpa ketahuan' : 'Slip past patrolling vision cones, grab the keycard, and extract'}"><style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style></head>
<body><div id="wrap"><canvas id="c"></canvas>
<div class="topbar"><span class="badge" id="hud">KEY 0/1 · ALERT 0%</span><div class="tgrp"><button id="btnMute">🔊</button><button id="btnPause">⏸</button><button id="btnReset">↻</button></div></div>
<div class="overlay" id="ov"><div class="card"><h1>${escapeHtmlText(title)}</h1><p>${idLang ? 'Hindari sorotan penjaga, ambil kunci, lalu kabur lewat pintu keluar' : 'Avoid guard cones, grab the keycard, reach the extraction gate'}</p><button class="playbtn" id="btnPlay">${idLang ? 'MULAI' : 'START'}</button></div></div>
<div class="touchbar"><div class="tgrp"><button class="tbtn" data-k="left">◀</button><button class="tbtn" data-k="up">▲</button><button class="tbtn" data-k="down">▼</button><button class="tbtn" data-k="right">▶</button></div><div class="tgrp"><button class="tbtn" data-k="dash">DASH</button></div></div>
</div>
<script>(function(){
var CFG=${cfg};${sharedAudioJs()}${sharedWeatherJs()}
var cv=document.getElementById('c'),ctx=cv.getContext('2d'),W=960,H=540,dpr=1;
function resize(){dpr=Math.min(window.devicePixelRatio||1,1.5);var r=cv.getBoundingClientRect();cv.width=Math.max(320,Math.floor(r.width*dpr));cv.height=Math.max(240,Math.floor(r.height*dpr));}
resize();window.addEventListener('resize',resize);
var keys={},touch={},mode='title',paused=false,pl={x:80,y:270,dash:0},hasKey=false,alertV=0,last=0,tSec=0;
var sIdx=(CFG.seed>>>0)%3;
var walls=sIdx===1?[[240,90,65,170],[240,350,65,130],[470,190,75,180],[690,80,65,160],[690,340,65,140]]:sIdx===2?[[280,140,70,220],[480,60,70,160],[480,340,70,160],[710,160,70,220]]:[[260,120,70,150],[260,340,70,130],[500,80,80,190],[520,350,80,140],[720,160,60,210]];
var gStart=sIdx===1?[160,350,180]:sIdx===2?[180,260,200]:[160,360,220];
var guards=[{x:420,y:gStart[0],vy:90,ang:0,dir:1},{x:640,y:gStart[1],vy:-100,ang:Math.PI,dir:-1},{x:820,y:gStart[2],vy:80,ang:Math.PI,dir:1}];
var keyPos=sIdx===1?{x:610,y:430}:sIdx===2?{x:615,y:105}:{x:650,y:95},exitPos={x:895,y:270};
function inp(k){return Boolean(keys[k]||touch[k]);}
function hitWall(x,y,r){return walls.some(function(w){return x+r>w[0]&&x-r<w[0]+w[2]&&y+r>w[1]&&y-r<w[1]+w[3];});}
function reset(){pl={x:80,y:270,dash:0};hasKey=false;alertV=0;guards[0].y=gStart[0];guards[1].y=gStart[1];guards[2].y=gStart[2];}
window.addEventListener('keydown',function(e){var k=e.key.toLowerCase();if(k==='arrowleft'||k==='a')keys.left=1;if(k==='arrowright'||k==='d')keys.right=1;if(k==='arrowup'||k==='w')keys.up=1;if(k==='arrowdown'||k==='s')keys.down=1;if(k===' ')keys.dash=1;});
window.addEventListener('keyup',function(e){var k=e.key.toLowerCase();if(k==='arrowleft'||k==='a')keys.left=0;if(k==='arrowright'||k==='d')keys.right=0;if(k==='arrowup'||k==='w')keys.up=0;if(k==='arrowdown'||k==='s')keys.down=0;if(k===' ')keys.dash=0;});
var tbtns=document.querySelectorAll('[data-k]');
for(var i=0;i<tbtns.length;i++){(function(b){var k=b.getAttribute('data-k');b.addEventListener('pointerdown',function(e){e.preventDefault();unlockAudio();touch[k]=1;});var up=function(){touch[k]=0;};b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('pointerleave',up);})(tbtns[i]);}
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnPause').addEventListener('click',function(){paused=!paused;this.textContent=paused?'▶':'⏸';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();reset();mode='play';paused=false;document.getElementById('ov').classList.add('hidden');startBgm();});
function loop(now){
  requestAnimationFrame(loop);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  if(mode==='play'&&!paused){
    var dx=(inp('right')?1:0)-(inp('left')?1:0),dy=(inp('down')?1:0)-(inp('up')?1:0),mag=Math.hypot(dx,dy)||1;
    var sp=(inp('dash')?300:185)*CFG.speedMult;
    var nx=Math.max(20,Math.min(W-20,pl.x+dx/mag*sp*dt)),ny=Math.max(20,Math.min(H-20,pl.y+dy/mag*sp*dt));
    if(!hitWall(nx,pl.y,14))pl.x=nx;if(!hitWall(pl.x,ny,14))pl.y=ny;
    if(!hasKey&&Math.hypot(pl.x-keyPos.x,pl.y-keyPos.y)<30){hasKey=true;tone(880,0.16,'triangle',0.14,220);}
    if(hasKey&&Math.hypot(pl.x-exitPos.x,pl.y-exitPos.y)<34){mode='over';stopBgm();var o=document.getElementById('ov');o.querySelector('h1').textContent=CFG.lblWin;o.classList.remove('hidden');}
    var seen=false;
    for(var i=0;i<guards.length;i++){
      var g=guards[i];g.y+=g.vy*dt;if(g.y<70||g.y>H-70)g.vy*=-1;
      g.ang=Math.atan2(g.vy,0)+Math.sin(tSec*1.4+i)*0.7;
      var gx=pl.x-g.x,gy=pl.y-g.y,gd=Math.hypot(gx,gy),angDiff=Math.abs(Math.atan2(Math.sin(Math.atan2(gy,gx)-g.ang),Math.cos(Math.atan2(gy,gx)-g.ang)));
      if(gd<185&&angDiff<0.42)seen=true;
    }
    alertV=seen?Math.min(100,alertV+dt*95):Math.max(0,alertV-dt*36);
    if(alertV>=100){mode='over';stopBgm();noiseBurst(0.18,0.22);var o2=document.getElementById('ov');o2.querySelector('h1').textContent=CFG.lblCaught;o2.classList.remove('hidden');}
    document.getElementById('hud').textContent='KEY '+(hasKey?'1/1':'0/1')+' · ALERT '+Math.round(alertV)+'%';
  }
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  ctx.fillStyle=CFG.pal.ground;for(var w=0;w<walls.length;w++){var wl=walls[w];ctx.fillRect(wl[0],wl[1],wl[2],wl[3]);ctx.strokeStyle=CFG.pal.groundEdge;ctx.lineWidth=2;ctx.strokeRect(wl[0],wl[1],wl[2],wl[3]);}
  for(var i=0;i<guards.length;i++){
    var g2=guards[i];ctx.fillStyle=alertV>20?'rgba(251,113,133,0.28)':'rgba(250,204,21,0.2)';
    ctx.beginPath();ctx.moveTo(g2.x,g2.y);ctx.arc(g2.x,g2.y,185,g2.ang-0.42,g2.ang+0.42);ctx.closePath();ctx.fill();
    ctx.fillStyle='#fb7185';ctx.beginPath();ctx.arc(g2.x,g2.y,16,0,6.283);ctx.fill();
  }
  if(!hasKey){ctx.fillStyle=CFG.pal.accent;ctx.beginPath();ctx.arc(keyPos.x,keyPos.y,13,0,6.283);ctx.fill();}
  ctx.strokeStyle=hasKey?'#4ade80':'#94a3b8';ctx.lineWidth=4;ctx.beginPath();ctx.roundRect(exitPos.x-22,exitPos.y-30,44,60,8);ctx.stroke();
  ctx.fillStyle=CFG.pal.primary;ctx.beginPath();ctx.arc(pl.x,pl.y,14,0,6.283);ctx.fill();
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script></body></html>`;
}

function buildTacticalGameHtml(
  title: string,
  pal: GenrePalette,
  div: ConceptDiversificationPackage,
  artStyle: string,
  idLang: boolean,
  rootHz: number,
): string {
  const cfg = safeJsonForInlineScript({
    pal, seed: div.effectiveSeed, rootHz,
    scale: scaleIntervalsForHint(div.audioDirection.scaleHint),
    bpm: Math.max(82, div.audioDirection.targetBpm - 14),
    timbre: div.audioDirection.timbre,
    weather: div.weatherAtmosphere.particleKind,
    motif: div.weatherAtmosphere.backdropMotif,
    lblWin: idLang ? 'MENANG TAKTIS!' : 'VICTORY!',
    lblLose: idLang ? 'GUGUR!' : 'DEFEAT!',
  });
  return `<!DOCTYPE html>
<html lang="${idLang ? 'id' : 'en'}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><title>${escapeHtmlText(title)}</title><meta name="game-genre" content="Tactical Turn-Based Grid"><meta name="game-controls" content="${idLang ? 'Ketuk petak biru untuk bergerak · merah untuk menyerang' : 'Tap blue tiles to move · red tiles to strike enemy units'}"><meta name="game-summary" content="${idLang ? 'Pimpin skuad 8x6 dalam pertempuran taktis berbasis giliran' : 'Command a turn-based squad across an 8x6 tactical skirmish grid'}"><style>${sharedCss(pal, artStyle, div.hudStyle.frameStyle)}</style></head>
<body><div id="wrap"><canvas id="c"></canvas>
<div class="topbar"><span class="badge" id="hud">TURN 1 · AP 2</span><div class="tgrp"><button id="btnEnd">${idLang ? 'GILIRAN' : 'END TURN'}</button><button id="btnMute">🔊</button><button id="btnReset">↻</button></div></div>
<div class="overlay" id="ov"><div class="card"><h1>${escapeHtmlText(title)}</h1><p>${idLang ? 'Ketuk petak biru untuk bergerak, petak merah untuk menyerang musuh' : 'Tap blue tiles to move, red tiles to strike enemy units'}</p><button class="playbtn" id="btnPlay">${idLang ? 'MULAI' : 'START'}</button></div></div>
</div>
<script>(function(){
var CFG=${cfg};${sharedAudioJs()}${sharedWeatherJs()}
var cv=document.getElementById('c'),ctx=cv.getContext('2d'),COLS=8,ROWS=6,W=800,H=600,TW=W/COLS,TH=H/ROWS,dpr=1;
function resize(){dpr=Math.min(window.devicePixelRatio||1,1.5);var r=cv.getBoundingClientRect();cv.width=Math.max(320,Math.floor(r.width*dpr));cv.height=Math.max(240,Math.floor(r.height*dpr));}
resize();window.addEventListener('resize',resize);
var mode='title',turn=1,ap=2,units=[],last=0,tSec=0;
function reset(){
  turn=1;ap=2;
  var tv=((CFG.seed>>>0)%3);
  units=tv===1?[
    {id:'h1',team:0,c:0,r:1,hp:100,max:100,atk:34},
    {id:'h2',team:0,c:2,r:4,hp:85,max:85,atk:28},
    {id:'e1',team:1,c:5,r:1,hp:75,max:75,atk:22},
    {id:'e2',team:1,c:7,r:2,hp:90,max:90,atk:25},
    {id:'e3',team:1,c:6,r:4,hp:65,max:65,atk:20}
  ]:tv===2?[
    {id:'h1',team:0,c:1,r:0,hp:100,max:100,atk:34},
    {id:'h2',team:0,c:1,r:5,hp:85,max:85,atk:28},
    {id:'e1',team:1,c:5,r:2,hp:75,max:75,atk:22},
    {id:'e2',team:1,c:6,r:3,hp:90,max:90,atk:25},
    {id:'e3',team:1,c:5,r:4,hp:65,max:65,atk:20}
  ]:[
    {id:'h1',team:0,c:1,r:2,hp:100,max:100,atk:34},
    {id:'h2',team:0,c:1,r:4,hp:85,max:85,atk:28},
    {id:'e1',team:1,c:6,r:1,hp:75,max:75,atk:22},
    {id:'e2',team:1,c:6,r:3,hp:90,max:90,atk:25},
    {id:'e3',team:1,c:5,r:5,hp:65,max:65,atk:20}
  ];
}
var sel=null;
function unitAt(c,r){return units.find(function(u){return u.hp>0&&u.c===c&&u.r===r;});}
function endTurn(){
  if(mode!=='play')return;
  var foes=units.filter(function(u){return u.team===1&&u.hp>0;});
  for(var i=0;i<foes.length;i++){
    var f=foes[i],heroes=units.filter(function(u){return u.team===0&&u.hp>0;});if(!heroes.length)break;
    heroes.sort(function(a,b){return Math.abs(a.c-f.c)+Math.abs(a.r-f.r)-(Math.abs(b.c-f.c)+Math.abs(b.r-f.r));});
    var t=heroes[0],dist=Math.abs(t.c-f.c)+Math.abs(t.r-f.r);
    if(dist===1){t.hp-=f.atk;noiseBurst(0.08,0.14);}
    else{
      var dc=Math.sign(t.c-f.c),dr=Math.sign(t.r-f.r);
      if(dc&&!unitAt(f.c+dc,f.r))f.c+=dc;else if(dr&&!unitAt(f.c,f.r+dr))f.r+=dr;
    }
  }
  turn++;ap=2;sel=null;checkEnd();
}
function checkEnd(){
  if(!units.some(function(u){return u.team===1&&u.hp>0;})){mode='over';stopBgm();var o=document.getElementById('ov');o.querySelector('h1').textContent=CFG.lblWin;o.classList.remove('hidden');}
  if(!units.some(function(u){return u.team===0&&u.hp>0;})){mode='over';stopBgm();var o2=document.getElementById('ov');o2.querySelector('h1').textContent=CFG.lblLose;o2.classList.remove('hidden');}
}
cv.addEventListener('pointerdown',function(e){
  if(mode!=='play')return;unlockAudio();
  var rc=cv.getBoundingClientRect(),c=Math.floor(((e.clientX-rc.left)/rc.width)*COLS),r=Math.floor(((e.clientY-rc.top)/rc.height)*ROWS);
  var u=unitAt(c,r);
  if(u&&u.team===0){sel=u;tone(480,0.06,'triangle',0.08,60);return;}
  if(sel&&ap>0){
    var d=Math.abs(sel.c-c)+Math.abs(sel.r-r);
    if(u&&u.team===1&&d<=2){u.hp-=sel.atk;ap--;tone(220,0.1,'sawtooth',0.12,-80);checkEnd();}
    else if(!u&&d<=2){sel.c=c;sel.r=r;ap--;tone(380,0.07,'sine',0.08,90);}
    if(ap<=0)endTurn();
  }
});
document.getElementById('btnEnd').addEventListener('click',endTurn);
document.getElementById('btnPlay').addEventListener('click',function(){unlockAudio();reset();mode='play';document.getElementById('ov').classList.add('hidden');startBgm();});
document.getElementById('btnMute').addEventListener('click',function(){muted=!muted;this.textContent=muted?'🔇':'🔊';});
document.getElementById('btnReset').addEventListener('click',function(){unlockAudio();reset();mode='play';document.getElementById('ov').classList.add('hidden');startBgm();});
function loop(now){
  requestAnimationFrame(loop);var dt=Math.min((now-last)/1000||0.016,0.05);last=now;tSec+=dt;
  document.getElementById('hud').textContent='TURN '+turn+' · AP '+ap;
  ctx.save();ctx.scale(cv.width/W,cv.height/H);
  drawSkyAndWeather(ctx,W,H,tSec,dt,CFG.pal,CFG.weather,CFG.motif);
  for(var r=0;r<ROWS;r++)for(var c=0;c<COLS;c++){
    ctx.fillStyle=(r+c)%2===0?'rgba(15,23,42,0.72)':'rgba(30,41,59,0.72)';
    ctx.fillRect(c*TW+2,r*TH+2,TW-4,TH-4);
    if(sel&&Math.abs(sel.c-c)+Math.abs(sel.r-r)<=2){
      var occ=unitAt(c,r);
      ctx.fillStyle=occ&&occ.team===1?'rgba(244,63,94,0.34)':'rgba(56,189,248,0.24)';
      ctx.fillRect(c*TW+2,r*TH+2,TW-4,TH-4);
    }
  }
  for(var i=0;i<units.length;i++){
    var un=units[i];if(un.hp<=0)continue;
    var ux=un.c*TW+TW/2,uy=un.r*TH+TH/2;
    ctx.fillStyle=un.team===0?CFG.pal.primary:CFG.pal.secondary;
    ctx.beginPath();ctx.arc(ux,uy,26,0,6.283);ctx.fill();
    if(sel===un){ctx.strokeStyle=CFG.pal.accent;ctx.lineWidth=4;ctx.stroke();}
    ctx.fillStyle='#0f172a';ctx.fillRect(ux-24,uy-36,48,6);
    ctx.fillStyle=un.team===0?'#4ade80':'#fb7185';ctx.fillRect(ux-24,uy-36,48*Math.max(0,un.hp/un.max),6);
  }
  ctx.restore();
}
requestAnimationFrame(loop);
})();</script></body></html>`;
}

/**
 * Generates a complete, strict-CSP, offline-ready playable HTML5 game package
 * strictly matched to the genre detected from the prompt, with rich diversification
 * even when called repeatedly with the exact same prompt.
 */
export function generateOfflineGenreGamePackage(input: OfflineGenreGameInput): AiGeneratedGamePackage {
  const prompt = (input.prompt || 'Lantern Guardian').trim();
  const dimension: AiGameDimension = input.dimension ?? '2.5D';
  const artStyle = input.artStyle || 'anime_cel';
  const baseSeed = Number.isFinite(input.seed) ? ((input.seed! >>> 0) || 2026) : allocateNonRepeatingEntropy('offline-game-seed');
  const variationSalt =
    input.variationSalt !== undefined && Number.isFinite(input.variationSalt)
      ? (input.variationSalt >>> 0)
      : allocateNonRepeatingEntropy('offline-game');

  const genre = input.genreOverride ?? inferGenreFromPrompt(prompt);
  const div = diversifyConceptPrompt({
    prompt,
    seed: baseSeed,
    variationSalt,
    context: { DimensionMode: dimension, ArtStyle: artStyle as never },
    avoidRecentRepeat: input.variationSalt === undefined,
  });
  const pal = derivePalette(div, artStyle);
  const idLang = isIndonesianPrompt(prompt);
  const roots = [196, 220, 246.94, 261.63, 293.66, 329.63];
  const rootHz = roots[div.effectiveSeed % roots.length]!;
  const title = div.variantTitle.slice(0, 72);

  let rawHtml: string;
  if (genre === 'fighting') {
    rawHtml = buildFightingGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else if (genre === 'racing') {
    rawHtml = buildRacingGameHtml(title, pal, div, artStyle, idLang, rootHz, div.effectiveSeed);
  } else if (genre === 'arcade_shooter') {
    rawHtml = buildShooterGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else if (genre === 'puzzle') {
    rawHtml = buildPuzzleGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else if (genre === 'rhythm') {
    rawHtml = buildRhythmGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else if (genre === 'tower_defense') {
    rawHtml = buildTowerDefenseGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else if (genre === 'stealth') {
    rawHtml = buildStealthGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else if (genre === 'tactical_isometric') {
    rawHtml = buildTacticalGameHtml(title, pal, div, artStyle, idLang, rootHz);
  } else {
    rawHtml = buildPlatformerGameHtml(title, pal, div, artStyle, genre, idLang, rootHz);
  }

  const hardened = injectSandboxCspAndHardening(rawHtml);
  const validation = validateGeneratedGameHtml(hardened);
  if (!validation.ok) {
    throw new Error(`OFFLINE_GENRE_HTML_INVALID:${validation.issues.join(',')}`);
  }

  return buildAiGamePackage({
    id: `offline-${genre}-${div.variantSignature.toLowerCase()}`,
    prompt,
    dimension,
    artStyle,
    html: validation.html,
    model: OFFLINE_GENRE_MODEL_ID,
    version: 1,
  });
}
