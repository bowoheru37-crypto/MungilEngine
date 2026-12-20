#include "mungil/mungil.h"
#include "mungil/math3d.h"
#include "mungil/geometry2d.h"
#include "mungil/scene3d.h"
#include "mungil/world_scale.h"
#include <float.h>
#include <math.h>
#include <assert.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static void handles(void){MungilWorld w;MungilHandle a,b;MungilEntityView v;mungil_world_init(&w);
 assert(mungil_entity_spawn(&w,10,20,&a)==MUNGIL_OK);assert(mungil_entity_read(&w,a,&v)==MUNGIL_OK);
 assert(v.x==10&&v.y==20);assert(mungil_entity_destroy(&w,a)==MUNGIL_OK);
 assert(mungil_entity_read(&w,a,&v)==MUNGIL_ERR_NOT_FOUND);assert(mungil_entity_spawn(&w,30,40,&b)==MUNGIL_OK);
 assert(a!=b);assert(mungil_entity_destroy(&w,a)==MUNGIL_ERR_NOT_FOUND);}
static void capacity(void){MungilWorld w;MungilHandle h;size_t i;mungil_world_init(&w);
 for(i=0;i<MUNGIL_MAX_ENTITIES;++i)assert(mungil_entity_spawn(&w,0,0,&h)==MUNGIL_OK);
 assert(mungil_entity_spawn(&w,0,0,&h)==MUNGIL_ERR_CAPACITY);assert(w.active_count==MUNGIL_MAX_ENTITIES);}
static void saturate(void){MungilWorld w;MungilHandle h;MungilEntityView v;mungil_world_init(&w);
 assert(mungil_entity_spawn(&w,INT32_MAX-1,INT32_MIN+1,&h)==MUNGIL_OK);
 assert(mungil_entity_set_velocity(&w,h,100,-100)==MUNGIL_OK);assert(mungil_world_step(&w)==MUNGIL_OK);
 assert(mungil_entity_read(&w,h,&v)==MUNGIL_OK);assert(v.x==INT32_MAX&&v.y==INT32_MIN);}
static void aabb_geometry(void){
 MungilAabb a={-10,-10,10,10},b={0,0,20,20},touch={10,-5,15,5},bad={5,0,-5,1},moved;
 uint8_t overlap=9u,contains=9u;
 assert(mungil_aabb_validate(&a)==MUNGIL_OK);
 assert(mungil_aabb_validate(&bad)==MUNGIL_ERR_RANGE);
 assert(mungil_aabb_overlaps(&a,&b,&overlap)==MUNGIL_OK&&overlap==1u);
 assert(mungil_aabb_overlaps(&a,&touch,&overlap)==MUNGIL_OK&&overlap==0u);
 assert(mungil_aabb_contains_point(&a,-10,10,&contains)==MUNGIL_OK&&contains==1u);
 assert(mungil_aabb_contains_point(&a,11,0,&contains)==MUNGIL_OK&&contains==0u);
 assert(mungil_aabb_translate(&a,5,-7,&moved)==MUNGIL_OK);
 assert(moved.min_x==-5&&moved.max_x==15&&moved.min_y==-17&&moved.max_y==3);
 assert(mungil_aabb_translate(&a,INT32_MAX,INT32_MIN,&moved)==MUNGIL_OK);
 assert(moved.min_x==INT32_MAX-10&&moved.max_x==INT32_MAX);
 assert(moved.min_y==INT32_MIN&&moved.max_y==INT32_MIN+10);
 overlap=77u;assert(mungil_aabb_overlaps(&bad,&a,&overlap)==MUNGIL_ERR_RANGE&&overlap==77u);
 assert(mungil_aabb_overlaps(NULL,&a,&overlap)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_aabb_contains_point(&a,0,0,NULL)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_aabb_translate(&bad,1,1,&moved)==MUNGIL_ERR_RANGE);
 assert(mungil_aabb_translate(&a,1,1,NULL)==MUNGIL_ERR_ARGUMENT);
}
static uint32_t property_rng=0x6d756e67u;
static uint32_t next_random(void){property_rng^=property_rng<<13;property_rng^=property_rng>>17;property_rng^=property_rng<<5;return property_rng;}
static int32_t random_coord(void){return (int32_t)(next_random()%20001u)-10000;}
static void aabb_properties(void){
 unsigned i;
 for(i=0;i<3000u;++i){
  MungilAabb a,b,ta,tb;uint8_t ab=0u,ba=0u,moved=0u;int32_t dx=random_coord()/4,dy=random_coord()/4;
  a.min_x=random_coord();a.min_y=random_coord();a.max_x=a.min_x+(int32_t)(next_random()%1001u);a.max_y=a.min_y+(int32_t)(next_random()%1001u);
  b.min_x=random_coord();b.min_y=random_coord();b.max_x=b.min_x+(int32_t)(next_random()%1001u);b.max_y=b.min_y+(int32_t)(next_random()%1001u);
  assert(mungil_aabb_overlaps(&a,&b,&ab)==MUNGIL_OK);
  assert(mungil_aabb_overlaps(&b,&a,&ba)==MUNGIL_OK&&ab==ba);
  assert(mungil_aabb_translate(&a,dx,dy,&ta)==MUNGIL_OK);
  assert(mungil_aabb_translate(&b,dx,dy,&tb)==MUNGIL_OK);
  assert(mungil_aabb_overlaps(&ta,&tb,&moved)==MUNGIL_OK&&moved==ab);
 }
}
static void save_roundtrip(void){
 MungilWorld a,b;MungilHandle h;uint8_t*x=malloc(mungil_save_max_size()),*y=malloc(mungil_save_max_size());size_t nx=0,ny=0;
 assert(x&&y);mungil_world_init(&a);assert(mungil_entity_spawn(&a,123,-456,&h)==MUNGIL_OK);
 assert(mungil_entity_set_velocity(&a,h,7,-9)==MUNGIL_OK);assert(mungil_world_step(&a)==MUNGIL_OK);
 assert(mungil_world_serialize(&a,x,mungil_save_max_size()-1u,&nx)==MUNGIL_ERR_BUFFER_TOO_SMALL&&nx==0u);
 assert(mungil_world_serialize(&a,x,mungil_save_max_size(),&nx)==MUNGIL_OK);
 assert(nx==mungil_save_max_size());
 assert(mungil_world_deserialize(&b,x,nx)==MUNGIL_OK);assert(mungil_world_serialize(&b,y,nx,&ny)==MUNGIL_OK);
 assert(nx==ny&&memcmp(x,y,nx)==0);free(x);free(y);
}
static void save_preserves_inactive_generations(void){
 MungilWorld source,loaded;MungilHandle stale,current;MungilEntityView view;
 uint8_t*save=malloc(mungil_save_max_size());size_t size=0u;
 assert(save);mungil_world_init(&source);
 assert(mungil_entity_spawn(&source,1,2,&stale)==MUNGIL_OK);
 assert(mungil_entity_destroy(&source,stale)==MUNGIL_OK);
 assert(mungil_world_serialize(&source,save,mungil_save_max_size(),&size)==MUNGIL_OK);
 assert(mungil_world_deserialize(&loaded,save,size)==MUNGIL_OK);
 assert(mungil_entity_spawn(&loaded,3,4,&current)==MUNGIL_OK);
 assert(current!=stale);
 assert(mungil_entity_read(&loaded,stale,&view)==MUNGIL_ERR_NOT_FOUND);
 assert(mungil_entity_read(&loaded,current,&view)==MUNGIL_OK&&view.x==3&&view.y==4);
 free(save);
}
static void corruption_atomicity(void){MungilWorld w;MungilHandle h;MungilEntityView a,b;uint8_t*x=malloc(mungil_save_max_size());size_t n=0;
 assert(x);mungil_world_init(&w);assert(mungil_entity_spawn(&w,11,22,&h)==MUNGIL_OK);
 assert(mungil_world_serialize(&w,x,mungil_save_max_size(),&n)==MUNGIL_OK);assert(mungil_entity_read(&w,h,&a)==MUNGIL_OK);
 x[n-1]^=0x40;assert(mungil_world_deserialize(&w,x,n)==MUNGIL_ERR_CHECKSUM);
 assert(mungil_entity_read(&w,h,&b)==MUNGIL_OK);assert(a.x==b.x&&a.y==b.y);free(x);}
static void malformed(void){MungilWorld w;uint8_t x[MUNGIL_SAVE_HEADER_SIZE]={0};x[0]='M';x[1]='N';x[2]='G';x[3]='1';x[4]=1;
 assert(mungil_world_deserialize(&w,x,sizeof(x)-1)==MUNGIL_ERR_FORMAT);
 assert(mungil_world_deserialize(&w,x,sizeof(x))==MUNGIL_ERR_FORMAT);}
static void invalid_args(void){MungilWorld w;MungilEntityView v;mungil_world_init(&w);
 assert(mungil_entity_read(&w,0,&v)==MUNGIL_ERR_NOT_FOUND);
 assert(mungil_entity_spawn(&w,0,0,NULL)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_world_step(NULL)==MUNGIL_ERR_ARGUMENT);}
static void put16le(uint8_t *p, uint16_t v) {
 p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8);
}
static void put32le(uint8_t *p, uint32_t v) {
 p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8);p[2]=(uint8_t)(v>>16);p[3]=(uint8_t)(v>>24);
}
static void refresh_crc(uint8_t *save,size_t size) {
 put32le(save+16,mungil_crc32(save+MUNGIL_SAVE_HEADER_SIZE,size-MUNGIL_SAVE_HEADER_SIZE));
}
static void expect_rejected_without_mutation(const uint8_t *save,size_t size,MungilStatus expected) {
 MungilWorld world;MungilHandle handle;MungilEntityView before,after;
 mungil_world_init(&world);
 assert(mungil_entity_spawn(&world,321,-654,&handle)==MUNGIL_OK);
 assert(mungil_entity_set_velocity(&world,handle,17,-19)==MUNGIL_OK);
 assert(mungil_entity_read(&world,handle,&before)==MUNGIL_OK);
 assert(mungil_world_deserialize(&world,save,size)==expected);
 assert(mungil_entity_read(&world,handle,&after)==MUNGIL_OK);
 assert(before.x==after.x&&before.y==after.y&&before.vx==after.vx&&before.vy==after.vy);
 assert(world.active_count==1u&&world.tick==0u);
}
static void serialization_bounds(void) {
 MungilWorld world;MungilHandle handle;uint8_t *save=malloc(mungil_save_max_size());size_t written=99u;
 assert(save);mungil_world_init(&world);
 assert(mungil_entity_spawn(&world,1,2,&handle)==MUNGIL_OK);
 assert(mungil_world_serialize(&world,save,mungil_save_max_size()-1u,&written)==MUNGIL_ERR_BUFFER_TOO_SMALL);
 assert(written==0u);
 assert(mungil_world_serialize(&world,save,mungil_save_max_size(),&written)==MUNGIL_OK);
 assert(written==mungil_save_max_size());
 /* Invalid in-memory worlds must not emit partial or misleading saves. */
 memset(save,0xa5,mungil_save_max_size());
 world.entities[0].generation=0u;
 written=99u;
 assert(mungil_world_serialize(&world,save,mungil_save_max_size(),&written)==MUNGIL_ERR_FORMAT);
 assert(written==0u&&save[0]==0xa5u);
 world.entities[0].generation=1u;
 world.active_count=0u;
 assert(mungil_world_serialize(&world,save,mungil_save_max_size(),&written)==MUNGIL_ERR_FORMAT);
 assert(written==0u&&save[0]==0xa5u);
 free(save);
}
static void malformed_save_records(void) {
 MungilWorld source;MungilHandle a,b;uint8_t *valid=malloc(mungil_save_max_size());uint8_t *bad=malloc(mungil_save_max_size()+1u);size_t size=0u;
 size_t slot2=MUNGIL_SAVE_HEADER_SIZE+2u*MUNGIL_SAVE_RECORD_SIZE;
 assert(valid&&bad);mungil_world_init(&source);
 assert(mungil_entity_spawn(&source,10,20,&a)==MUNGIL_OK);
 assert(mungil_entity_spawn(&source,30,40,&b)==MUNGIL_OK);
 assert(mungil_world_serialize(&source,valid,mungil_save_max_size(),&size)==MUNGIL_OK);
 assert(size==mungil_save_max_size());

 memcpy(bad,valid,size);put16le(bad+MUNGIL_SAVE_HEADER_SIZE+MUNGIL_SAVE_RECORD_SIZE,0u);
 refresh_crc(bad,size);
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_FORMAT);

 memcpy(bad,valid,size);put16le(bad+MUNGIL_SAVE_HEADER_SIZE,(uint16_t)MUNGIL_MAX_ENTITIES);
 refresh_crc(bad,size);
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_FORMAT);

 memcpy(bad,valid,size);put16le(bad+MUNGIL_SAVE_HEADER_SIZE+2u,0u);
 refresh_crc(bad,size);
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_FORMAT);

 memcpy(bad,valid,size);put32le(bad+MUNGIL_SAVE_HEADER_SIZE+20u,2u);
 refresh_crc(bad,size);
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_FORMAT);

 memcpy(bad,valid,size);put32le(bad+slot2+4u,1u);
 refresh_crc(bad,size);
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_FORMAT);

 memcpy(bad,valid,size);put32le(bad+8u,0u);
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_RANGE);

 memcpy(bad,valid,size);put16le(bad+6u,(uint16_t)(MUNGIL_MAX_ENTITIES-1u));
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_RANGE);

 memcpy(bad,valid,size);put16le(bad+6u,(uint16_t)(MUNGIL_MAX_ENTITIES+1u));
 expect_rejected_without_mutation(bad,size,MUNGIL_ERR_RANGE);

 memcpy(bad,valid,size);bad[size]=0u;
 expect_rejected_without_mutation(bad,size+1u,MUNGIL_ERR_FORMAT);
 free(valid);free(bad);
}
static void fixed_step_counter(void *context) { ++*(uint32_t *)context; }
static void fixed_loop_scheduler(void) {
 MungilFixedLoop loop;uint32_t calls=0u,steps=0u;float alpha=9.0f;
 assert(mungil_fixed_loop_init(&loop,0u,4u)==MUNGIL_ERR_RANGE);
 assert(mungil_fixed_loop_init(&loop,60u,0u)==MUNGIL_ERR_RANGE);
 assert(mungil_fixed_loop_init(&loop,60u,4u)==MUNGIL_OK);
 assert(mungil_fixed_loop_advance(&loop,100u,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==0u&&calls==0u&&alpha==0.0f);
 assert(mungil_fixed_loop_advance(&loop,16666766ull,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==1u&&calls==1u&&alpha<0.001f);
 /* A backwards monotonic clock sample is treated as zero elapsed time. */
 assert(mungil_fixed_loop_advance(&loop,50u,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==0u&&calls==1u);
 /* Delta is clamped and catch-up work is bounded; overload drops the backlog. */
 assert(mungil_fixed_loop_advance(&loop,1000000050ull,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==4u&&calls==5u&&loop.dropped_frames==1u&&alpha==0.0f);
 loop.dropped_frames=UINT32_MAX;
 assert(mungil_fixed_loop_advance(&loop,1250000050ull,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==4u&&loop.dropped_frames==UINT32_MAX);
 assert(mungil_fixed_loop_reset(&loop)==MUNGIL_OK);
 assert(loop.started==0u&&loop.accumulator_ns==0u);
 assert(mungil_fixed_loop_advance(&loop,500u,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==0u);
 assert(mungil_fixed_loop_advance(&loop,500u,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_OK);
 assert(steps==0u);
 assert(mungil_fixed_loop_advance(NULL,0u,fixed_step_counter,&calls,&steps,&alpha)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_fixed_loop_advance(&loop,0u,NULL,&calls,&steps,&alpha)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_fixed_loop_advance(&loop,0u,fixed_step_counter,&calls,NULL,&alpha)==MUNGIL_ERR_ARGUMENT);
}


static void rle_decode_safety(void) {
 const uint8_t encoded[]={3u,(uint8_t)'A',2u,(uint8_t)'B'};
 const uint8_t odd[]={2u,(uint8_t)'C',1u};
 const uint8_t zero_run[]={0u,(uint8_t)'D'};
 uint8_t output[8],before[8];size_t written=99u;
 memset(output,0xcc,sizeof(output));
 assert(mungil_rle_decode(encoded,sizeof(encoded),output,2u,sizeof(output),&written)==MUNGIL_OK);
 assert(written==5u&&output[0]==0xcc&&output[1]==0xcc);
 assert(output[2]=='A'&&output[3]=='A'&&output[4]=='A'&&output[5]=='B'&&output[6]=='B');
 memcpy(before,output,sizeof(output));
 written=99u;
 assert(mungil_rle_decode(odd,sizeof(odd),output,0u,sizeof(output),&written)==MUNGIL_ERR_FORMAT);
 assert(written==0u&&memcmp(output,before,sizeof(output))==0);
 assert(mungil_rle_decode(zero_run,sizeof(zero_run),output,0u,sizeof(output),&written)==MUNGIL_ERR_FORMAT);
 assert(written==0u&&memcmp(output,before,sizeof(output))==0);
 assert(mungil_rle_decode(encoded,2u,output,7u,sizeof(output),&written)==MUNGIL_ERR_BUFFER_TOO_SMALL);
 assert(written==0u&&memcmp(output,before,sizeof(output))==0);
 assert(mungil_rle_decode(encoded,sizeof(encoded),output,SIZE_MAX,sizeof(output),&written)==MUNGIL_ERR_RANGE);
 assert(mungil_rle_decode(NULL,2u,output,0u,sizeof(output),&written)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_rle_decode(encoded,sizeof(encoded),NULL,0u,sizeof(output),&written)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_rle_decode(NULL,0u,NULL,0u,0u,&written)==MUNGIL_OK&&written==0u);
 assert(mungil_rle_decode(encoded,sizeof(encoded),output,0u,sizeof(output),NULL)==MUNGIL_ERR_ARGUMENT);
}


#include "mungil/math3d.h"
#include <math.h>
static void math3d_contracts(void) {
    MungilVec3 a={3.0f,4.0f,0.0f}, b={-4.0f,3.0f,2.0f}, out={7.0f,8.0f,9.0f};
    MungilQuat q={0.0f,0.0f,0.0f,1.0f}, qn;
    MungilMat4 identity, transform, projection, product, before;
    MungilVec3 translation={2.0f,3.0f,4.0f}, scale={1.0f,2.0f,3.0f};
    MungilAabb3 box={{-1.0f,-1.0f,-1.0f},{1.0f,1.0f,1.0f}};
    MungilAabb3 touching={{1.0f,-1.0f,-1.0f},{2.0f,1.0f,1.0f}};
    uint8_t overlap=9u;float dot=0.0f;
    assert(mungil_vec3_normalize(&a,&out)==MUNGIL_OK);
    assert(fabsf(out.x-0.6f)<1e-6f&&fabsf(out.y-0.8f)<1e-6f);
    assert(mungil_vec3_dot(&a,&b,&dot)==MUNGIL_OK&&fabsf(dot)==0.0f);
    assert(mungil_vec3_cross(&a,&b,&out)==MUNGIL_OK&&out.z==25.0f);
    {
        MungilVec3 extreme={FLT_MAX,FLT_MAX,0.0f};
        assert(mungil_vec3_normalize(&extreme,&out)==MUNGIL_OK);
        assert(fabsf(out.x*out.x+out.y*out.y-1.0f)<1e-5f);
    }
    {
        MungilVec3 zero={0.0f,0.0f,0.0f};
        out.x=7.0f;out.y=8.0f;out.z=9.0f;
        assert(mungil_vec3_normalize(&zero,&out)==MUNGIL_ERR_RANGE);
        assert(out.x==7.0f&&out.y==8.0f&&out.z==9.0f);
    }
    {
        MungilQuat extreme={FLT_MAX,FLT_MAX,0.0f,FLT_MAX};
        assert(mungil_quat_normalize(&extreme,&qn)==MUNGIL_OK);
        assert(fabsf(qn.x*qn.x+qn.y*qn.y+qn.z*qn.z+qn.w*qn.w-1.0f)<1e-5f);
    }
    assert(mungil_mat4_identity(&identity)==MUNGIL_OK);
    assert(mungil_mat4_from_transform(&translation,&q,&scale,&transform)==MUNGIL_OK);
    assert(transform.m[0]==1.0f&&transform.m[5]==2.0f&&transform.m[10]==3.0f);
    assert(transform.m[12]==2.0f&&transform.m[13]==3.0f&&transform.m[14]==4.0f);
    assert(mungil_mat4_multiply(&identity,&transform,&product)==MUNGIL_OK);
    assert(memcmp(&product,&transform,sizeof(product))==0);
    assert(mungil_mat4_perspective(1.0f,1.5f,0.1f,100.0f,&projection)==MUNGIL_OK);
    assert(projection.m[11]==-1.0f&&projection.m[15]==0.0f);
    before=projection;
    assert(mungil_mat4_perspective(1.0f,0.0f,0.1f,100.0f,&projection)==MUNGIL_ERR_RANGE);
    assert(memcmp(&before,&projection,sizeof(before))==0);
    assert(mungil_aabb3_overlaps(&box,&touching,&overlap)==MUNGIL_OK&&overlap==0u);
    touching.min.x=0.5f;
    assert(mungil_aabb3_overlaps(&box,&touching,&overlap)==MUNGIL_OK&&overlap==1u);
    touching.min.x=NAN;overlap=77u;
    assert(mungil_aabb3_overlaps(&box,&touching,&overlap)==MUNGIL_ERR_RANGE&&overlap==77u);
    assert(mungil_vec3_add(NULL,&a,&out)==MUNGIL_ERR_ARGUMENT);
}


static void math3d_numeric_properties(void) {
    const float tiny=nextafterf(0.0f,1.0f);
    MungilVec3 tiny_vec={tiny,0.0f,0.0f}, normalized={7.0f,8.0f,9.0f};
    MungilQuat tiny_quat={0.0f,tiny,0.0f,0.0f}, normalized_quat;
    MungilQuat identity_quat={0.0f,0.0f,0.0f,1.0f};
    const float half_sqrt=0.7071067811865475f;
    MungilQuat rot_z={0.0f,0.0f,half_sqrt,half_sqrt};
    MungilQuat rot_x={half_sqrt,0.0f,0.0f,half_sqrt};
    MungilQuat zx,xz;
    MungilMat4 transform,identity,in_place,before;
    MungilVec3 translation={0.0f,0.0f,0.0f},scale={1.0f,1.0f,1.0f};
    MungilAabb3 a,b;
    unsigned i;

    assert(tiny>0.0f);
    assert(mungil_vec3_normalize(&tiny_vec,&normalized)==MUNGIL_OK);
    assert(normalized.x==1.0f&&normalized.y==0.0f&&normalized.z==0.0f);
    assert(mungil_quat_normalize(&tiny_quat,&normalized_quat)==MUNGIL_OK);
    assert(normalized_quat.x==0.0f&&normalized_quat.y==1.0f&&
           normalized_quat.z==0.0f&&normalized_quat.w==0.0f);

    assert(mungil_quat_multiply(&identity_quat,&rot_z,&zx)==MUNGIL_OK);
    assert(fabsf(zx.z-rot_z.z)<1e-6f&&fabsf(zx.w-rot_z.w)<1e-6f);
    assert(mungil_quat_multiply(&rot_z,&rot_x,&zx)==MUNGIL_OK);
    assert(mungil_quat_multiply(&rot_x,&rot_z,&xz)==MUNGIL_OK);
    assert(fabsf(zx.x-xz.x)>0.1f||fabsf(zx.y-xz.y)>0.1f||
           fabsf(zx.z-xz.z)>0.1f);

    assert(mungil_mat4_from_transform(&translation,&rot_z,&scale,&transform)==MUNGIL_OK);
    assert(fabsf(transform.m[0])<1e-6f);
    assert(fabsf(transform.m[1]-1.0f)<1e-6f);
    assert(fabsf(transform.m[4]+1.0f)<1e-6f);
    assert(fabsf(transform.m[5])<1e-6f);

    assert(mungil_mat4_identity(&identity)==MUNGIL_OK);
    in_place=transform;
    assert(mungil_mat4_multiply(&identity,&in_place,&in_place)==MUNGIL_OK);
    assert(memcmp(&in_place,&transform,sizeof(transform))==0);

    before=transform;
    {
        MungilMat4 invalid=identity;
        invalid.m[5]=NAN;
        assert(mungil_mat4_multiply(&invalid,&transform,&transform)==MUNGIL_ERR_RANGE);
        assert(memcmp(&transform,&before,sizeof(transform))==0);
    }
    {
        MungilQuat zero={0.0f,0.0f,0.0f,0.0f};
        assert(mungil_mat4_from_transform(&translation,&zero,&scale,&transform)==MUNGIL_ERR_RANGE);
        assert(memcmp(&transform,&before,sizeof(transform))==0);
    }

    for(i=0;i<2000u;++i) {
        uint8_t ab=0u,ba=0u;
        int32_t ax=random_coord(),ay=random_coord(),az=random_coord();
        int32_t bx=random_coord(),by=random_coord(),bz=random_coord();
        a.min.x=(float)ax;a.min.y=(float)ay;a.min.z=(float)az;
        a.max.x=a.min.x+(float)(next_random()%501u);
        a.max.y=a.min.y+(float)(next_random()%501u);
        a.max.z=a.min.z+(float)(next_random()%501u);
        b.min.x=(float)bx;b.min.y=(float)by;b.min.z=(float)bz;
        b.max.x=b.min.x+(float)(next_random()%501u);
        b.max.y=b.min.y+(float)(next_random()%501u);
        b.max.z=b.min.z+(float)(next_random()%501u);
        assert(mungil_aabb3_overlaps(&a,&b,&ab)==MUNGIL_OK);
        assert(mungil_aabb3_overlaps(&b,&a,&ba)==MUNGIL_OK);
        assert(ab==ba);
    }
}


static MungilStatus scene3d_create_at(
    MungilScene3D *scene,
    float x,
    MungilScene3DHandle *out_handle
) {
    const MungilVec3 translation={x,0.0f,0.0f};
    const MungilQuat rotation={0.0f,0.0f,0.0f,1.0f};
    const MungilVec3 scale={1.0f,1.0f,1.0f};
    return mungil_scene3d_create(scene,&translation,&rotation,&scale,out_handle);
}

static void scene3d_hierarchy_contracts(void) {
    MungilScene3D scene;
    MungilScene3DHandle root,child,grandchild,replacement,invalid_parent;
    MungilMat4 world;
    mungil_scene3d_init(&scene);

    assert(scene3d_create_at(&scene,10.0f,&root)==MUNGIL_OK);
    assert(scene3d_create_at(&scene,2.0f,&child)==MUNGIL_OK);
    assert(scene3d_create_at(&scene,3.0f,&grandchild)==MUNGIL_OK);
    assert(scene.active_count==3u);

    assert(mungil_scene3d_set_parent(&scene,child,&root)==MUNGIL_OK);
    assert(mungil_scene3d_set_parent(&scene,grandchild,&child)==MUNGIL_OK);
    assert(mungil_scene3d_update_world(&scene)==MUNGIL_OK);
    assert(mungil_scene3d_read_world(&scene,grandchild,&world)==MUNGIL_OK);
    assert(fabsf(world.m[12]-15.0f)<1e-5f);

    /* Reject self-parenting and ancestor cycles without changing the valid hierarchy. */
    assert(mungil_scene3d_set_parent(&scene,root,&root)==MUNGIL_ERR_RANGE);
    assert(mungil_scene3d_set_parent(&scene,root,&grandchild)==MUNGIL_ERR_RANGE);
    invalid_parent.slot=MUNGIL_SCENE3D_MAX_NODES;
    invalid_parent.generation=1u;
    assert(mungil_scene3d_set_parent(&scene,grandchild,&invalid_parent)==MUNGIL_ERR_NOT_FOUND);
    assert(mungil_scene3d_update_world(&scene)==MUNGIL_OK);
    assert(mungil_scene3d_read_world(&scene,grandchild,&world)==MUNGIL_OK);
    assert(fabsf(world.m[12]-15.0f)<1e-5f);

    /* Parent deletion is rejected until children are detached. */
    assert(mungil_scene3d_destroy(&scene,child)==MUNGIL_ERR_RANGE);
    assert(mungil_scene3d_destroy(&scene,root)==MUNGIL_ERR_RANGE);
    assert(mungil_scene3d_set_parent(&scene,grandchild,NULL)==MUNGIL_OK);
    assert(mungil_scene3d_destroy(&scene,child)==MUNGIL_OK);
    assert(mungil_scene3d_read_world(&scene,child,&world)==MUNGIL_ERR_NOT_FOUND);
    assert(scene3d_create_at(&scene,99.0f,&replacement)==MUNGIL_OK);
    assert(replacement.slot==child.slot);
    assert(replacement.generation!=child.generation);
    assert(mungil_scene3d_destroy(&scene,root)==MUNGIL_OK);
    assert(mungil_scene3d_destroy(&scene,grandchild)==MUNGIL_OK);
    assert(mungil_scene3d_destroy(&scene,replacement)==MUNGIL_OK);
    assert(scene.active_count==0u);
}

static void scene3d_update_is_atomic_on_invalid_transform(void) {
    MungilScene3D scene;
    MungilScene3DHandle root,child;
    MungilMat4 before,after;
    mungil_scene3d_init(&scene);
    assert(scene3d_create_at(&scene,4.0f,&root)==MUNGIL_OK);
    assert(scene3d_create_at(&scene,5.0f,&child)==MUNGIL_OK);
    assert(mungil_scene3d_set_parent(&scene,child,&root)==MUNGIL_OK);
    assert(mungil_scene3d_update_world(&scene)==MUNGIL_OK);
    assert(mungil_scene3d_read_world(&scene,child,&before)==MUNGIL_OK);

    /* Simulate corrupted in-memory state: failed recomputation must not publish partial matrices. */
    scene.nodes[root.slot].local_translation.x=NAN;
    assert(mungil_scene3d_update_world(&scene)==MUNGIL_ERR_RANGE);
    assert(mungil_scene3d_read_world(&scene,child,&after)==MUNGIL_OK);
    assert(memcmp(&before,&after,sizeof(before))==0);
}

static void scene3d_bounded_max_depth_and_capacity(void) {
    MungilScene3D scene;
    MungilScene3DHandle handles[MUNGIL_SCENE3D_MAX_NODES],overflow;
    MungilMat4 world;
    uint32_t i;
    mungil_scene3d_init(&scene);
    for(i=0u;i<MUNGIL_SCENE3D_MAX_NODES;++i) {
        assert(scene3d_create_at(&scene,1.0f,&handles[i])==MUNGIL_OK);
    }
    /* Reverse slot order so update_world must walk the full unresolved parent chain. */
    for(i=0u;i+1u<MUNGIL_SCENE3D_MAX_NODES;++i) {
        assert(mungil_scene3d_set_parent(&scene,handles[i],&handles[i+1u])==MUNGIL_OK);
    }
    assert(scene.active_count==MUNGIL_SCENE3D_MAX_NODES);
    assert(scene3d_create_at(&scene,1.0f,&overflow)==MUNGIL_ERR_CAPACITY);
    assert(mungil_scene3d_update_world(&scene)==MUNGIL_OK);
    assert(mungil_scene3d_read_world(&scene,handles[0],&world)==MUNGIL_OK);
    assert(fabsf(world.m[12]-(float)MUNGIL_SCENE3D_MAX_NODES)<1e-3f);
}

static void geometry_ray_aabb_contracts(void);
static void geometry_ray_triangle_contracts(void);
static void geometry_frustum_contracts(void);
static void cross_platform_conformance(void);
static void geometry2d_contracts(void);
static void world_scale_contracts(void);

int main(void){world_scale_contracts();geometry2d_contracts();cross_platform_conformance();geometry_frustum_contracts();geometry_ray_triangle_contracts();geometry_ray_aabb_contracts();scene3d_bounded_max_depth_and_capacity();scene3d_update_is_atomic_on_invalid_transform();scene3d_hierarchy_contracts();math3d_numeric_properties();math3d_contracts();rle_decode_safety();fixed_loop_scheduler();handles();capacity();saturate();aabb_geometry();aabb_properties();save_roundtrip();save_preserves_inactive_generations();corruption_atomicity();malformed();invalid_args();serialization_bounds();malformed_save_records();puts("Mungil portable core tests: PASS");return 0;}


static void geometry_ray_aabb_contracts(void) {
    const MungilAabb3 box={{-1.0f,-1.0f,-1.0f},{1.0f,1.0f,1.0f}};
    MungilRay3 ray={{-2.0f,0.0f,0.0f},{2.0f,0.0f,0.0f}};
    uint8_t hit=9u;
    float distance=99.0f;
    assert(mungil_ray3_intersect_aabb(&ray,&box,&hit,&distance)==MUNGIL_OK);
    assert(hit==1u&&fabsf(distance-0.5f)<1e-6f);
    ray.origin.x=0.0f;ray.direction.x=1.0f;
    assert(mungil_ray3_intersect_aabb(&ray,&box,&hit,&distance)==MUNGIL_OK);
    assert(hit==1u&&distance==0.0f);
    ray.origin.x=2.0f;ray.direction.x=0.0f;ray.direction.y=1.0f;
    assert(mungil_ray3_intersect_aabb(&ray,&box,&hit,&distance)==MUNGIL_OK);
    assert(hit==0u&&distance==0.0f);
    ray.origin.x=2.0f;ray.origin.y=0.0f;ray.direction.x=-1.0f;ray.direction.y=0.0f;
    assert(mungil_ray3_intersect_aabb(&ray,&box,&hit,&distance)==MUNGIL_OK);
    assert(hit==1u&&fabsf(distance-1.0f)<1e-6f);
    hit=77u;distance=88.0f;ray.direction.x=0.0f;ray.direction.y=0.0f;ray.direction.z=0.0f;
    assert(mungil_ray3_intersect_aabb(&ray,&box,&hit,&distance)==MUNGIL_ERR_RANGE);
    assert(hit==77u&&distance==88.0f);
}

static void geometry_ray_triangle_contracts(void) {
    const MungilVec3 a={0.0f,0.0f,0.0f}, b={1.0f,0.0f,0.0f}, c={0.0f,1.0f,0.0f};
    MungilRay3 ray={{0.25f,0.25f,1.0f},{0.0f,0.0f,-2.0f}};
    uint8_t hit=9u;
    float distance=99.0f,u=99.0f,v=99.0f;
    assert(mungil_ray3_intersect_triangle(&ray,&a,&b,&c,&hit,&distance,&u,&v)==MUNGIL_OK);
    assert(hit==1u&&fabsf(distance-0.5f)<1e-6f);
    assert(fabsf(u-0.25f)<1e-6f&&fabsf(v-0.25f)<1e-6f);
    /* Two-sided intersection: reverse the ray direction and start below the plane. */
    ray.origin.z=-1.0f;ray.direction.z=2.0f;
    assert(mungil_ray3_intersect_triangle(&ray,&a,&b,&c,&hit,&distance,&u,&v)==MUNGIL_OK);
    assert(hit==1u&&fabsf(distance-0.5f)<1e-6f);
    ray.origin.x=2.0f;ray.origin.y=2.0f;ray.origin.z=1.0f;ray.direction.z=-1.0f;
    assert(mungil_ray3_intersect_triangle(&ray,&a,&b,&c,&hit,&distance,&u,&v)==MUNGIL_OK);
    assert(hit==0u&&distance==0.0f&&u==0.0f&&v==0.0f);
    {
        const MungilVec3 degenerate={2.0f,0.0f,0.0f};
        ray.origin.x=0.25f;ray.origin.y=0.25f;ray.origin.z=1.0f;
        assert(mungil_ray3_intersect_triangle(&ray,&a,&b,&degenerate,&hit,&distance,&u,&v)==MUNGIL_OK);
        assert(hit==0u);
    }
    hit=71u;distance=72.0f;u=73.0f;v=74.0f;ray.direction.x=NAN;
    assert(mungil_ray3_intersect_triangle(&ray,&a,&b,&c,&hit,&distance,&u,&v)==MUNGIL_ERR_RANGE);
    assert(hit==71u&&distance==72.0f&&u==73.0f&&v==74.0f);
}

static void geometry_frustum_contracts(void) {
    MungilMat4 identity;
    MungilFrustum3 frustum;
    MungilAabb3 inside={{-0.5f,-0.5f,-0.5f},{0.5f,0.5f,0.5f}};
    MungilAabb3 outside={{2.0f,0.0f,0.0f},{3.0f,0.5f,0.5f}};
    MungilAabb3 touching={{1.0f,-0.2f,-0.2f},{2.0f,0.2f,0.2f}};
    uint8_t visible=9u;
    assert(mungil_mat4_identity(&identity)==MUNGIL_OK);
    assert(mungil_frustum3_from_matrix(&identity,&frustum)==MUNGIL_OK);
    assert(mungil_frustum3_intersects_aabb(&frustum,&inside,&visible)==MUNGIL_OK&&visible==1u);
    assert(mungil_frustum3_intersects_aabb(&frustum,&outside,&visible)==MUNGIL_OK&&visible==0u);
    assert(mungil_frustum3_intersects_aabb(&frustum,&touching,&visible)==MUNGIL_OK&&visible==1u);
    visible=55u;identity.m[0]=NAN;
    assert(mungil_frustum3_from_matrix(&identity,&frustum)==MUNGIL_ERR_RANGE);
    assert(visible==55u);
    assert(mungil_frustum3_intersects_aabb(NULL,&inside,&visible)==MUNGIL_ERR_ARGUMENT);
    frustum.planes[5].normal.x=NAN;visible=66u;
    assert(mungil_frustum3_intersects_aabb(&frustum,&outside,&visible)==MUNGIL_ERR_RANGE);
    assert(visible==66u);
    frustum.planes[5].normal.x=0.0f;frustum.planes[5].normal.y=0.0f;frustum.planes[5].normal.z=0.0f;
    assert(mungil_frustum3_intersects_aabb(&frustum,&inside,&visible)==MUNGIL_ERR_RANGE);
    assert(visible==66u);
}

static void cross_platform_conformance(void) {
    MungilFixedLoop loop;
    MungilWorld world;
    uint8_t buf[MUNGIL_SAVE_HEADER_SIZE + MUNGIL_MAX_ENTITIES * MUNGIL_SAVE_RECORD_SIZE];
    size_t out_n = 0u;
    uint32_t i;
    uint32_t crc;
    MungilVec3 vn;
    const MungilVec3 vin = {3.0f, 4.0f, 0.0f};
    const MungilQuat qa = {0.0f, 0.70710677f, 0.0f, 0.70710677f};
    const MungilQuat qb = {0.0f, 0.70710677f, 0.0f, 0.70710677f};
    MungilQuat qout;
    const uint8_t rle_src[4] = {3u, 170u, 2u, 85u};
    uint8_t rle_dst[5];
    size_t rle_written = 0u;

    assert(MUNGIL_SAVE_VERSION == 2u);
    assert(MUNGIL_SAVE_HEADER_SIZE == 20u);
    assert(MUNGIL_SAVE_RECORD_SIZE == 24u);
    assert(MUNGIL_MAX_ENTITIES == 256u);
    assert(MUNGIL_SCENE3D_MAX_NODES == 128u);
    assert(mungil_save_max_size() == 6164u);
    assert(mungil_fixed_loop_init(&loop, 30u, 3u) == MUNGIL_OK);
    assert(loop.step_ns == 33333333ull);

    /* Match conformance_v1.json MNG1 v2 layout + CRC32 (0xd69fbb2e == 3600792366) */
    mungil_world_init(&world);
    world.tick = 42u;
    world.active_count = 2u;
    world.entities[0].active = 1u;
    world.entities[0].generation = 2u;
    world.entities[0].x = 1024;
    world.entities[0].y = -512;
    world.entities[0].vx = 12;
    world.entities[0].vy = -8;
    world.entities[17].active = 1u;
    world.entities[17].generation = 1u;
    world.entities[17].x = 0;
    world.entities[17].y = 256;
    world.entities[17].vx = 0;
    world.entities[17].vy = 64;
    for (i = 0u; i < MUNGIL_MAX_ENTITIES; ++i) {
        if (world.entities[i].generation == 0u) world.entities[i].generation = 1u;
    }
    assert(mungil_world_serialize(&world, buf, sizeof(buf), &out_n) == MUNGIL_OK);
    assert(out_n == 6164u);
    crc = (uint32_t)buf[16] | ((uint32_t)buf[17] << 8) | ((uint32_t)buf[18] << 16) | ((uint32_t)buf[19] << 24);
    assert(crc == 3600792366u);

    /* Conformance Math3D & RLE parity */
    assert(mungil_vec3_normalize(&vin, &vn) == MUNGIL_OK);
    assert(fabsf(vn.x - 0.6f) < 1e-6f && fabsf(vn.y - 0.8f) < 1e-6f && fabsf(vn.z) < 1e-6f);
    assert(mungil_quat_multiply(&qa, &qb, &qout) == MUNGIL_OK);
    assert(fabsf(qout.y - 1.0f) < 1e-5f && fabsf(qout.w) < 1e-5f);
    assert(mungil_rle_decode(rle_src, sizeof(rle_src), rle_dst, 0u, sizeof(rle_dst), &rle_written) == MUNGIL_OK);
    assert(rle_written == 5u && rle_dst[0] == 170u && rle_dst[3] == 85u && rle_dst[4] == 85u);
}



static void geometry2d_contracts(void) {
    MungilVec2 a={3.0f,4.0f},b={-1.0f,2.0f},out={77.0f,88.0f};
    MungilSegment2 h={{0.0f,0.0f},{2.0f,2.0f}},v={{0.0f,2.0f},{2.0f,0.0f}};
    MungilSegment2 col={{1.0f,1.0f},{3.0f,3.0f}},miss={{3.0f,0.0f},{4.0f,0.0f}};
    MungilVec2 point={0.0f,0.0f},hitpoint={9.0f,9.0f};
    MungilAabb2 box={{-1.0f,-1.0f},{1.0f,1.0f}},touch={{1.0f,0.0f},{2.0f,1.0f}};
    MungilCircle2 circle={{0.0f,0.0f},2.0f},circle2={{3.0f,0.0f},1.0f};
    const float polygon[10]={0.0f,0.0f,4.0f,0.0f,4.0f,3.0f,2.0f,4.0f,0.0f,3.0f};
    uint8_t flag=0u;float scalar=0.0f,t=0.0f,u=0.0f;double area=0.0;
    assert(mungil_vec2_add(&a,&b,&out)==MUNGIL_OK&&out.x==2.0f&&out.y==6.0f);
    assert(mungil_vec2_dot(&a,&b,&scalar)==MUNGIL_OK&&scalar==5.0f);
    assert(mungil_vec2_cross(&a,&b,&scalar)==MUNGIL_OK&&scalar==10.0f);
    assert(mungil_vec2_length(&a,&scalar)==MUNGIL_OK&&fabsf(scalar-5.0f)<1e-6f);
    assert(mungil_vec2_normalize(&a,&out)==MUNGIL_OK&&fabsf(out.x-0.6f)<1e-6f&&fabsf(out.y-0.8f)<1e-6f);
    assert(mungil_vec2_normalize(&point,&out)==MUNGIL_ERR_RANGE);
    assert(mungil_segment2_intersect(&h,&v,&flag,&hitpoint,&t,&u)==MUNGIL_OK);
    assert(flag==1u&&fabsf(hitpoint.x-1.0f)<1e-6f&&fabsf(hitpoint.y-1.0f)<1e-6f);
    assert(fabsf(t-0.5f)<1e-6f&&fabsf(u-0.5f)<1e-6f);
    assert(mungil_segment2_intersect(&h,&col,&flag,&hitpoint,&t,&u)==MUNGIL_OK&&flag==1u);
    assert(fabsf(hitpoint.x-1.0f)<1e-6f&&fabsf(t-0.5f)<1e-6f);
    assert(mungil_segment2_intersect(&h,&miss,&flag,&hitpoint,&t,&u)==MUNGIL_OK&&flag==0u);
    assert(mungil_segment2_closest_point(&h,&a,&out,&t)==MUNGIL_OK);
    assert(fabsf(out.x-2.0f)<1e-6f&&fabsf(out.y-2.0f)<1e-6f&&fabsf(t-1.0f)<1e-6f);
    assert(mungil_aabb2_overlaps(&box,&touch,&flag)==MUNGIL_OK&&flag==1u);
    assert(mungil_circle2_contains(&circle,&a,&flag)==MUNGIL_OK&&flag==0u);
    assert(mungil_circle2_overlaps(&circle,&circle2,&flag)==MUNGIL_OK&&flag==1u);
    assert(mungil_polygon2_signed_area(polygon,5u,&area)==MUNGIL_OK&&fabs(area-14.0)<1e-9);
    point.x=2.0f;point.y=2.0f;
    assert(mungil_polygon2_contains_point(polygon,5u,&point,&flag)==MUNGIL_OK&&flag==1u);
    point.x=5.0f;point.y=2.0f;
    assert(mungil_polygon2_contains_point(polygon,5u,&point,&flag)==MUNGIL_OK&&flag==0u);
    point.x=4.0f;point.y=1.0f;
    assert(mungil_polygon2_contains_point(polygon,5u,&point,&flag)==MUNGIL_OK&&flag==1u);
    out.x=123.0f;out.y=456.0f;
    a.x=NAN;
    assert(mungil_vec2_add(&a,&b,&out)==MUNGIL_ERR_RANGE&&out.x==123.0f&&out.y==456.0f);
    assert(mungil_polygon2_contains_point(polygon,2u,&point,&flag)==MUNGIL_ERR_RANGE);
}


static void world_scale_contracts(void) {
    MungilWorldPosition point, origin, moved, low, high, before;
    MungilRelativeWorldPosition relative = {7.0, 8.0, 9.0};
    MungilRelativeWorldPosition unchanged = relative;

    assert(mungil_world_position_from_meters(1500.0, -1500.0, 0.0, &point) == MUNGIL_OK);
    assert(point.cell_x == 1 && point.cell_y == -2 && point.cell_z == 0);
    assert(point.offset_x == 500.0 && point.offset_y == 500.0 && point.offset_z == 0.0);
    assert(mungil_world_position_validate(&point) == MUNGIL_OK);

    assert(mungil_world_position_normalize(
        -MUNGIL_WORLD_MAX_SAFE_CELL, 0, 0,
        (2.0 * (double)MUNGIL_WORLD_MAX_SAFE_CELL - 2.0) * MUNGIL_WORLD_CELL_METERS,
        0.0, 0.0, &moved) == MUNGIL_OK);
    fprintf(stderr, "world-scale boundary: cell=%lld offset=%.17g expected_cell=%lld\\n",
            (long long)moved.cell_x, moved.offset_x,
            (long long)(MUNGIL_WORLD_MAX_SAFE_CELL - 2));
    assert(moved.cell_x == MUNGIL_WORLD_MAX_SAFE_CELL - 2);
    assert(moved.offset_x == 0.0);

    assert(mungil_world_position_from_meters(1400.0, -1500.0, 0.0, &origin) == MUNGIL_OK);
    assert(mungil_world_position_relative(&point, &origin, 1000.0, &relative) == MUNGIL_OK);
    assert(relative.x == 100.0 && relative.y == 0.0 && relative.z == 0.0);

    assert(mungil_world_position_from_meters(999.5, 0.125, 0.0, &point) == MUNGIL_OK);
    assert(mungil_world_position_translate(&point, 1.0, 0.0, 0.0, &moved) == MUNGIL_OK);
    assert(moved.cell_x == 1 && moved.offset_x == 0.5);
    assert(moved.offset_y == 0.125);

    assert(mungil_world_position_normalize(100, 0, 0, 0.0, 0.0, 0.0, &origin) == MUNGIL_OK);
    assert(mungil_world_position_normalize(101, 0, 0, 0.0, 0.0, 0.0, &point) == MUNGIL_OK);
    assert(mungil_world_position_relative(&point, &origin, DBL_MAX, &relative) == MUNGIL_OK);
    assert(relative.x == 1000.0 && relative.y == 0.0 && relative.z == 0.0);

    assert(mungil_world_position_normalize(
        -MUNGIL_WORLD_MAX_SAFE_CELL, 0, 0, 0.0, 0.0, 0.0, &low) == MUNGIL_OK);
    assert(mungil_world_position_normalize(
        MUNGIL_WORLD_MAX_SAFE_CELL, 0, 0, 0.0, 0.0, 0.0, &high) == MUNGIL_OK);
    relative = unchanged;
    assert(mungil_world_position_relative(&high, &low, DBL_MAX, &relative) == MUNGIL_ERR_RANGE);
    assert(memcmp(&relative, &unchanged, sizeof(relative)) == 0);

    before = high;
    assert(mungil_world_position_normalize(
        MUNGIL_WORLD_MAX_SAFE_CELL, 0, 0, 1000.0, 0.0, 0.0, &high) == MUNGIL_ERR_RANGE);
    assert(memcmp(&high, &before, sizeof(high)) == 0);

    assert(mungil_world_position_from_meters(NAN, 0.0, 0.0, &high) == MUNGIL_ERR_RANGE);
    assert(memcmp(&high, &before, sizeof(high)) == 0);
    assert(mungil_world_position_relative(NULL, &origin, 100.0, &relative) == MUNGIL_ERR_ARGUMENT);
}
