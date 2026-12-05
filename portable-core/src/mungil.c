#include "mungil/mungil.h"
#include <limits.h>
#include <string.h>

static int32_t sat_add(int32_t a,int32_t b) {
 if (b>0 && a>INT32_MAX-b) return INT32_MAX;
 if (b<0 && a<INT32_MIN-b) return INT32_MIN;
 return a+b;
}
static uint16_t next_gen(uint16_t g) { g=(uint16_t)(g+1u); return g==0u?1u:g; }
static MungilEntity *resolve(MungilWorld *w,MungilHandle h) {
 uint32_t raw=h&0xffffu; uint16_t gen=(uint16_t)(h>>16); MungilEntity *e;
 if (!w || raw==0u || gen==0u) return NULL;
 --raw; if (raw>=MUNGIL_MAX_ENTITIES) return NULL;
 e=&w->entities[raw]; return (e->active && e->generation==gen)?e:NULL;
}
static const MungilEntity *resolve_c(const MungilWorld *w,MungilHandle h) {
 uint32_t raw=h&0xffffu; uint16_t gen=(uint16_t)(h>>16); const MungilEntity *e;
 if (!w || raw==0u || gen==0u) return NULL;
 --raw; if (raw>=MUNGIL_MAX_ENTITIES) return NULL;
 e=&w->entities[raw]; return (e->active && e->generation==gen)?e:NULL;
}
void mungil_world_init(MungilWorld *w) {
 size_t i; if (!w) return; memset(w,0,sizeof(*w));
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i) w->entities[i].generation=1u;
}
MungilStatus mungil_entity_spawn(MungilWorld *w,int32_t x,int32_t y,MungilHandle *out) {
 size_t i; if(!w||!out) return MUNGIL_ERR_ARGUMENT; *out=0u;
 if(w->active_count>=MUNGIL_MAX_ENTITIES) return MUNGIL_ERR_CAPACITY;
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i) {
  MungilEntity *e=&w->entities[i];
  if(!e->active) {
   e->x=x;e->y=y;e->vx=0;e->vy=0;if(!e->generation)e->generation=1u;
   e->active=1u;e->reserved=0u;++w->active_count;
   *out=((uint32_t)e->generation<<16)|(uint32_t)(i+1u);return MUNGIL_OK;
  }
 }
 return MUNGIL_ERR_CAPACITY;
}
MungilStatus mungil_entity_destroy(MungilWorld *w,MungilHandle h) {
 MungilEntity *e=resolve(w,h);
 if(!e) return MUNGIL_ERR_NOT_FOUND;
 e->active=0u;e->x=e->y=e->vx=e->vy=0;e->generation=next_gen(e->generation);
 if(w->active_count) --w->active_count;
 return MUNGIL_OK;
}
MungilStatus mungil_entity_set_velocity(MungilWorld *w,MungilHandle h,int32_t vx,int32_t vy) {
 MungilEntity *e=resolve(w,h);
 if(!e) return MUNGIL_ERR_NOT_FOUND;
 e->vx=vx;e->vy=vy;
 return MUNGIL_OK;
}
MungilStatus mungil_entity_read(const MungilWorld *w,MungilHandle h,MungilEntityView *out) {
 const MungilEntity *e;
 if(!out) return MUNGIL_ERR_ARGUMENT;
 e=resolve_c(w,h);
 if(!e) return MUNGIL_ERR_NOT_FOUND;
 out->x=e->x;out->y=e->y;out->vx=e->vx;out->vy=e->vy;
 return MUNGIL_OK;
}
MungilStatus mungil_fixed_loop_init(MungilFixedLoop *loop,uint32_t hz,uint32_t max_steps) {
 if(!loop)return MUNGIL_ERR_ARGUMENT;
 if(hz==0u||hz>1000000000u||max_steps==0u)return MUNGIL_ERR_RANGE;
 memset(loop,0,sizeof(*loop));
 loop->step_ns=1000000000ull/(uint64_t)hz;
 if(loop->step_ns==0u)return MUNGIL_ERR_RANGE;
 loop->max_steps=max_steps;
 return MUNGIL_OK;
}
MungilStatus mungil_fixed_loop_reset(MungilFixedLoop *loop) {
 if(!loop)return MUNGIL_ERR_ARGUMENT;
 loop->accumulator_ns=0u;
 loop->previous_ns=0u;
 loop->started=0u;
 return MUNGIL_OK;
}
MungilStatus mungil_fixed_loop_advance(MungilFixedLoop *loop,uint64_t now_ns,
 MungilFixedStepCallback callback,void *context,uint32_t *out_steps,float *out_alpha) {
 uint64_t delta;
 uint32_t steps=0u;
 if(!loop||!callback||!out_steps||!out_alpha)return MUNGIL_ERR_ARGUMENT;
 if(loop->step_ns==0u||loop->max_steps==0u)return MUNGIL_ERR_RANGE;
 *out_steps=0u;*out_alpha=0.0f;
 if(!loop->started) {
  loop->previous_ns=now_ns;
  loop->started=1u;
  return MUNGIL_OK;
 }
 delta=now_ns>=loop->previous_ns?now_ns-loop->previous_ns:0u;
 loop->previous_ns=now_ns;
 if(delta>250000000ull)delta=250000000ull;
 if(UINT64_MAX-loop->accumulator_ns<delta)loop->accumulator_ns=UINT64_MAX;
 else loop->accumulator_ns+=delta;
 while(loop->accumulator_ns>=loop->step_ns&&steps<loop->max_steps) {
  callback(context);
  loop->accumulator_ns-=loop->step_ns;
  ++steps;
 }
 if(loop->accumulator_ns>=loop->step_ns) {
  loop->accumulator_ns=0u;
  if(loop->dropped_frames<UINT32_MAX)++loop->dropped_frames;
 }
 *out_steps=steps;
 *out_alpha=(float)((double)loop->accumulator_ns/(double)loop->step_ns);
 if(*out_alpha<0.0f)*out_alpha=0.0f;
 if(*out_alpha>1.0f)*out_alpha=1.0f;
 return MUNGIL_OK;
}
MungilStatus mungil_world_step(MungilWorld *w) {
 size_t i;if(!w)return MUNGIL_ERR_ARGUMENT;
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i) if(w->entities[i].active) {
  w->entities[i].x=sat_add(w->entities[i].x,w->entities[i].vx);
  w->entities[i].y=sat_add(w->entities[i].y,w->entities[i].vy);
 }
 ++w->tick;return MUNGIL_OK;
}
MungilStatus mungil_aabb_validate(const MungilAabb *b) {
 if(!b)return MUNGIL_ERR_ARGUMENT;
 if(b->min_x>b->max_x||b->min_y>b->max_y)return MUNGIL_ERR_RANGE;
 return MUNGIL_OK;
}
MungilStatus mungil_aabb_overlaps(const MungilAabb *a,const MungilAabb *b,uint8_t *out) {
 MungilStatus status;
 if(!out)return MUNGIL_ERR_ARGUMENT;
 status=mungil_aabb_validate(a);if(status!=MUNGIL_OK)return status;
 status=mungil_aabb_validate(b);if(status!=MUNGIL_OK)return status;
 *out=(uint8_t)(a->min_x<b->max_x&&a->max_x>b->min_x&&a->min_y<b->max_y&&a->max_y>b->min_y);
 return MUNGIL_OK;
}
MungilStatus mungil_aabb_contains_point(const MungilAabb *b,int32_t x,int32_t y,uint8_t *out) {
 MungilStatus status;
 if(!out)return MUNGIL_ERR_ARGUMENT;
 status=mungil_aabb_validate(b);if(status!=MUNGIL_OK)return status;
 *out=(uint8_t)(x>=b->min_x&&x<=b->max_x&&y>=b->min_y&&y<=b->max_y);
 return MUNGIL_OK;
}
MungilStatus mungil_aabb_translate(const MungilAabb *b,int32_t dx,int32_t dy,MungilAabb *out) {
 MungilStatus status;MungilAabb moved;
 if(!out)return MUNGIL_ERR_ARGUMENT;
 status=mungil_aabb_validate(b);if(status!=MUNGIL_OK)return status;
 moved.min_x=sat_add(b->min_x,dx);moved.max_x=sat_add(b->max_x,dx);
 moved.min_y=sat_add(b->min_y,dy);moved.max_y=sat_add(b->max_y,dy);
 *out=moved;return MUNGIL_OK;
}
uint32_t mungil_crc32(const uint8_t *data,size_t n) {
 uint32_t crc=0xffffffffu;size_t i;unsigned b;if(!data&&n)return 0u;
 for(i=0;i<n;++i){crc^=data[i];for(b=0;b<8u;++b){uint32_t mask=(uint32_t)-(int32_t)(crc&1u);crc=(crc>>1)^(0xedb88320u&mask);}}
 return crc^0xffffffffu;
}
MungilStatus mungil_rle_decode(const uint8_t *src,size_t src_size,uint8_t *dst,
 size_t dst_offset,size_t dst_capacity,size_t *out_written) {
 size_t i,produced=0u,write_offset;
 if(!out_written)return MUNGIL_ERR_ARGUMENT;
 *out_written=0u;
 if((src_size>0u&&!src)||(src_size>0u&&!dst))return MUNGIL_ERR_ARGUMENT;
 if(dst_offset>dst_capacity)return MUNGIL_ERR_RANGE;
 if((src_size&1u)!=0u)return MUNGIL_ERR_FORMAT;
 /* Validate the complete stream and capacity before changing caller memory. */
 for(i=0u;i<src_size;i+=2u) {
  size_t run=(size_t)src[i];
  if(run==0u)return MUNGIL_ERR_FORMAT;
  if(produced>dst_capacity-dst_offset||run>dst_capacity-dst_offset-produced)
   return MUNGIL_ERR_BUFFER_TOO_SMALL;
  produced+=run;
 }
 write_offset=dst_offset;
 for(i=0u;i<src_size;i+=2u) {
  size_t run=(size_t)src[i],j;
  uint8_t value=src[i+1u];
  for(j=0u;j<run;++j)dst[write_offset++]=value;
 }
 *out_written=produced;
 return MUNGIL_OK;
}
static void put16(uint8_t*p,uint16_t v){p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8);}
static void put32(uint8_t*p,uint32_t v){p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8);p[2]=(uint8_t)(v>>16);p[3]=(uint8_t)(v>>24);}
static uint16_t get16(const uint8_t*p){return(uint16_t)((uint16_t)p[0]|((uint16_t)p[1]<<8));}
static uint32_t get32(const uint8_t*p){return(uint32_t)p[0]|((uint32_t)p[1]<<8)|((uint32_t)p[2]<<16)|((uint32_t)p[3]<<24);}
static int32_t geti32(const uint8_t*p){uint32_t v=get32(p);if(v<=(uint32_t)INT32_MAX)return(int32_t)v;return(int32_t)(-1-(int32_t)(UINT32_MAX-v));}
size_t mungil_save_max_size(void){return MUNGIL_SAVE_HEADER_SIZE+(size_t)MUNGIL_MAX_ENTITIES*MUNGIL_SAVE_RECORD_SIZE;}
MungilStatus mungil_world_serialize(const MungilWorld*w,uint8_t*buf,size_t cap,size_t*out_n) {
 size_t i,off=MUNGIL_SAVE_HEADER_SIZE,required;
 uint16_t active_count=0u;
 if(!w||!buf||!out_n)return MUNGIL_ERR_ARGUMENT;
 *out_n=0u;
 /* Validate the public world structure before writing any output bytes. */
 if(w->reserved!=0u)return MUNGIL_ERR_FORMAT;
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i) {
  const MungilEntity*e=&w->entities[i];
  if(e->active>1u||e->generation==0u||e->reserved!=0u)return MUNGIL_ERR_FORMAT;
  if(e->active)++active_count;
 }
 if(active_count!=w->active_count)return MUNGIL_ERR_FORMAT;
 required=mungil_save_max_size();
 if(cap<required)return MUNGIL_ERR_BUFFER_TOO_SMALL;
 buf[0]='M';buf[1]='N';buf[2]='G';buf[3]='1';
 put16(buf+4,MUNGIL_SAVE_VERSION);
 /* Version 2 stores every slot, including inactive generations, to prevent stale-handle aliasing after load. */
 put16(buf+6,(uint16_t)MUNGIL_MAX_ENTITIES);
 put32(buf+8,(uint32_t)(MUNGIL_MAX_ENTITIES*MUNGIL_SAVE_RECORD_SIZE));
 put32(buf+12,w->tick);
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i) {
  const MungilEntity*e=&w->entities[i];
  put16(buf+off,(uint16_t)i);
  put16(buf+off+2,e->generation?e->generation:1u);
  put32(buf+off+4,(uint32_t)(e->active?e->x:0));
  put32(buf+off+8,(uint32_t)(e->active?e->y:0));
  put32(buf+off+12,(uint32_t)(e->active?e->vx:0));
  put32(buf+off+16,(uint32_t)(e->active?e->vy:0));
  put32(buf+off+20,e->active?1u:0u);
  off+=MUNGIL_SAVE_RECORD_SIZE;
 }
 put32(buf+16,mungil_crc32(buf+MUNGIL_SAVE_HEADER_SIZE,off-MUNGIL_SAVE_HEADER_SIZE));
 *out_n=off;
 return MUNGIL_OK;
}
MungilStatus mungil_world_deserialize(MungilWorld*w,const uint8_t*buf,size_t n) {
 uint16_t count,i;
 uint32_t payload,crc;
 uint8_t seen[MUNGIL_MAX_ENTITIES];
 size_t expected,off;
 if(!w||!buf)return MUNGIL_ERR_ARGUMENT;
 if(n<MUNGIL_SAVE_HEADER_SIZE)return MUNGIL_ERR_FORMAT;
 if(buf[0]!='M'||buf[1]!='N'||buf[2]!='G'||buf[3]!='1'||get16(buf+4)!=MUNGIL_SAVE_VERSION)
  return MUNGIL_ERR_FORMAT;
 count=get16(buf+6);payload=get32(buf+8);crc=get32(buf+16);
 if(count!=MUNGIL_MAX_ENTITIES||payload!=(uint32_t)(MUNGIL_MAX_ENTITIES*MUNGIL_SAVE_RECORD_SIZE))
  return MUNGIL_ERR_RANGE;
 expected=MUNGIL_SAVE_HEADER_SIZE+(size_t)payload;
 if(n!=expected)return MUNGIL_ERR_FORMAT;
 if(mungil_crc32(buf+MUNGIL_SAVE_HEADER_SIZE,payload)!=crc)return MUNGIL_ERR_CHECKSUM;
 memset(seen,0,sizeof(seen));
 off=MUNGIL_SAVE_HEADER_SIZE;
 for(i=0;i<count;++i) {
  uint16_t index=get16(buf+off),gen=get16(buf+off+2);
  uint32_t active=get32(buf+off+20);
  if(index>=MUNGIL_MAX_ENTITIES||!gen||seen[index]||active>1u)
   return MUNGIL_ERR_FORMAT;
  if(active==0u&&(get32(buf+off+4)!=0u||get32(buf+off+8)!=0u||
     get32(buf+off+12)!=0u||get32(buf+off+16)!=0u))
   return MUNGIL_ERR_FORMAT;
  seen[index]=1u;
  off+=MUNGIL_SAVE_RECORD_SIZE;
 }
 /* A full slot table plus unique in-range indices guarantees every generation is restored. */
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i)if(!seen[i])return MUNGIL_ERR_FORMAT;
 /* Mutate only after the complete input has passed validation. */
 mungil_world_init(w);
 w->tick=get32(buf+12);
 off=MUNGIL_SAVE_HEADER_SIZE;
 for(i=0;i<count;++i) {
  uint16_t index=get16(buf+off);
  MungilEntity*e=&w->entities[index];
  uint32_t active=get32(buf+off+20);
  e->generation=get16(buf+off+2);
  if(active) {
   e->x=geti32(buf+off+4);e->y=geti32(buf+off+8);
   e->vx=geti32(buf+off+12);e->vy=geti32(buf+off+16);
   e->active=1u;++w->active_count;
  }
  off+=MUNGIL_SAVE_RECORD_SIZE;
 }
 return MUNGIL_OK;
}
