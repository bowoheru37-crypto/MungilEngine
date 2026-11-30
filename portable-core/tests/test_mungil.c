#include "mungil/mungil.h"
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
static void save_roundtrip(void){MungilWorld a,b;MungilHandle h;uint8_t*x=malloc(mungil_save_max_size()),*y=malloc(mungil_save_max_size());size_t nx=0,ny=0;
 assert(x&&y);mungil_world_init(&a);assert(mungil_entity_spawn(&a,123,-456,&h)==MUNGIL_OK);
 assert(mungil_entity_set_velocity(&a,h,7,-9)==MUNGIL_OK);assert(mungil_world_step(&a)==MUNGIL_OK);
 assert(mungil_world_serialize(&a,x,MUNGIL_SAVE_HEADER_SIZE+MUNGIL_SAVE_RECORD_SIZE,&nx)==MUNGIL_OK);
 assert(nx==MUNGIL_SAVE_HEADER_SIZE+MUNGIL_SAVE_RECORD_SIZE);
 assert(mungil_world_serialize(&a,y,nx-1u,&ny)==MUNGIL_ERR_BUFFER_TOO_SMALL&&ny==0u);
 assert(mungil_world_deserialize(&b,x,nx)==MUNGIL_OK);
 assert(mungil_world_serialize(&b,y,nx,&ny)==MUNGIL_OK);
 assert(nx==ny&&memcmp(x,y,nx)==0);free(x);free(y);}
static void corruption_atomicity(void){MungilWorld w;MungilHandle h;MungilEntityView a,b;uint8_t*x=malloc(mungil_save_max_size());size_t n=0;
 assert(x);mungil_world_init(&w);assert(mungil_entity_spawn(&w,11,22,&h)==MUNGIL_OK);
 assert(mungil_world_serialize(&w,x,mungil_save_max_size(),&n)==MUNGIL_OK);assert(mungil_entity_read(&w,h,&a)==MUNGIL_OK);
 x[n-1]^=0x40;assert(mungil_world_deserialize(&w,x,n)==MUNGIL_ERR_CHECKSUM);
 assert(mungil_entity_read(&w,h,&b)==MUNGIL_OK);assert(a.x==b.x&&a.y==b.y);free(x);}
static void malformed(void){MungilWorld w;uint8_t x[MUNGIL_SAVE_HEADER_SIZE]={0};x[0]='M';x[1]='N';x[2]='G';x[3]='1';x[4]=2;
 assert(mungil_world_deserialize(&w,x,sizeof(x)-1)==MUNGIL_ERR_FORMAT);
 assert(mungil_world_deserialize(&w,x,sizeof(x))==MUNGIL_ERR_FORMAT);}
static void invalid_args(void){MungilWorld w;MungilEntityView v;mungil_world_init(&w);
 assert(mungil_entity_read(&w,0,&v)==MUNGIL_ERR_NOT_FOUND);
 assert(mungil_entity_spawn(&w,0,0,NULL)==MUNGIL_ERR_ARGUMENT);
 assert(mungil_world_step(NULL)==MUNGIL_ERR_ARGUMENT);}
int main(void){handles();capacity();saturate();aabb_geometry();save_roundtrip();corruption_atomicity();malformed();invalid_args();puts("Mungil portable core tests: PASS");return 0;}
