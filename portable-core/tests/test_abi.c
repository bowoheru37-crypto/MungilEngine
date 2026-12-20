#include "mungil/abi.h"
#include <assert.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
int main(void){
 MungilAbiWorld*w=NULL,*copy=NULL;MungilAbiEntityHandle h=0;MungilAbiEntity e;
 uint32_t tick=0,active=0;size_t n=0,written=0;uint8_t*b;
 assert(mungil_abi_version()==1u);assert(mungil_abi_max_entities()>0u);
 assert(mungil_abi_world_create(NULL)==MUNGIL_ABI_ERR_ARGUMENT);
 assert(mungil_abi_world_create(&w)==MUNGIL_ABI_OK&&w);
 assert(mungil_abi_entity_spawn(w,10,-4,&h)==MUNGIL_ABI_OK&&h);
 assert(mungil_abi_entity_set_velocity(w,h,3,2)==MUNGIL_ABI_OK);
 assert(mungil_abi_world_step(w)==MUNGIL_ABI_OK);
 assert(mungil_abi_entity_read(w,h,&e)==MUNGIL_ABI_OK);
 assert(e.x==13&&e.y==-2&&e.vx==3&&e.vy==2);
 assert(mungil_abi_world_get_tick(w,&tick)==MUNGIL_ABI_OK&&tick==1u);
 assert(mungil_abi_world_get_active_count(w,&active)==MUNGIL_ABI_OK&&active==1u);
 assert(mungil_abi_world_serialized_size(&n)==MUNGIL_ABI_OK&&n>0u&&n<=MUNGIL_ABI_MAX_SERIALIZED_BYTES);
 b=(uint8_t*)malloc(n);assert(b);memset(b,0xa5,n);
 assert(mungil_abi_world_serialize(w,b,n-1u,&written)==MUNGIL_ABI_ERR_BUFFER_TOO_SMALL);
 assert(written==0u&&b[0]==0xa5u);
 assert(mungil_abi_world_serialize(w,b,n,&written)==MUNGIL_ABI_OK&&written==n);
 assert(mungil_abi_world_create(&copy)==MUNGIL_ABI_OK);
 assert(mungil_abi_world_deserialize(copy,b,written)==MUNGIL_ABI_OK);
 assert(mungil_abi_entity_read(copy,h,&e)==MUNGIL_ABI_OK&&e.x==13&&e.y==-2);
 b[written-1u]^=1u;
 assert(mungil_abi_world_deserialize(copy,b,written)==MUNGIL_ABI_ERR_CHECKSUM);
 assert(mungil_abi_entity_destroy(copy,h)==MUNGIL_ABI_OK);
 assert(mungil_abi_entity_read(copy,h,&e)==MUNGIL_ABI_ERR_NOT_FOUND);
 assert(mungil_abi_entity_read(NULL,h,&e)==MUNGIL_ABI_ERR_ARGUMENT);
 free(b);mungil_abi_world_destroy(&w);mungil_abi_world_destroy(&copy);
 mungil_abi_world_destroy(NULL);assert(!w&&!copy);return 0;
}

