/* RUN54 research-only broad-phase comparison. No production runtime dependency. */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#define ITEM_COUNT 128u
#define GRID_SIDE 64u
#define GRID_CELLS (GRID_SIDE * GRID_SIDE)
#define CELL_SIZE 128
#define GRID_ORIGIN (-4096)
#define MAX_CELLS_PER_ITEM 256u
#define REPEATS 100u
typedef struct Box { int32_t min_x,min_y,max_x,max_y; } Box;
typedef struct Metrics { uint32_t candidates,overlaps; double milliseconds; } Metrics;
static uint32_t rng_state=0x4d554e47u;
static uint32_t random_u32(void){rng_state^=rng_state<<13;rng_state^=rng_state>>17;rng_state^=rng_state<<5;return rng_state;}
static int32_t random_range(int32_t lo,int32_t hi){return lo+(int32_t)(random_u32()%(uint32_t)(hi-lo+1));}
static int overlaps(const Box*a,const Box*b){return a->min_x<b->max_x&&a->max_x>b->min_x&&a->min_y<b->max_y&&a->max_y>b->min_y;}
static int floor_div(int64_t v,int d){int64_t q=v/d,r=v%d;if(r<0)--q;return(int)q;}
static uint32_t count_overlaps(const Box b[ITEM_COUNT]){uint32_t n=0;unsigned i,j;for(i=0;i<ITEM_COUNT;++i)for(j=i+1;j<ITEM_COUNT;++j)if(overlaps(&b[i],&b[j]))++n;return n;}
static uint32_t sweep_candidates(const Box b[ITEM_COUNT],unsigned char pairs[ITEM_COUNT][ITEM_COUNT]){
 unsigned order[ITEM_COUNT],i,j,k;uint32_t n=0;
 memset(pairs,0,ITEM_COUNT*ITEM_COUNT*sizeof(pairs[0][0]));
 for(i=0;i<ITEM_COUNT;++i)order[i]=i;
 for(i=1;i<ITEM_COUNT;++i){unsigned key=order[i];j=i;while(j>0&&b[order[j-1]].min_x>b[key].min_x){order[j]=order[j-1];--j;}order[j]=key;}
 for(i=0;i<ITEM_COUNT;++i){const Box*a=&b[order[i]];for(k=i+1;k<ITEM_COUNT;++k){const Box*z=&b[order[k]];if(z->min_x>=a->max_x)break;{unsigned lo=order[i]<order[k]?order[i]:order[k],hi=order[i]<order[k]?order[k]:order[i];pairs[lo][hi]=1u;++n;}}}
 return n;
}
static uint32_t grid_candidates(const Box b[ITEM_COUNT],unsigned char pairs[ITEM_COUNT][ITEM_COUNT]){
 uint64_t cells[GRID_CELLS][2];
 unsigned overflow[ITEM_COUNT],overflow_n=0,touched[GRID_CELLS],touched_n=0;
 unsigned i,x,y;uint32_t n=0;memset(cells,0,sizeof(cells));memset(pairs,0,ITEM_COUNT*ITEM_COUNT*sizeof(pairs[0][0]));
 for(i=0;i<ITEM_COUNT;++i){
  int x0,x1,y0,y1;uint64_t cell_n;
  if(b[i].min_x>=b[i].max_x||b[i].min_y>=b[i].max_y){overflow[overflow_n++]=i;continue;}
  x0=floor_div((int64_t)b[i].min_x-GRID_ORIGIN,CELL_SIZE);x1=floor_div((int64_t)b[i].max_x-1-GRID_ORIGIN,CELL_SIZE);
  y0=floor_div((int64_t)b[i].min_y-GRID_ORIGIN,CELL_SIZE);y1=floor_div((int64_t)b[i].max_y-1-GRID_ORIGIN,CELL_SIZE);
  if(x0<0||y0<0||x1>=(int)GRID_SIDE||y1>=(int)GRID_SIDE||x1<x0||y1<y0){overflow[overflow_n++]=i;continue;}
  cell_n=(uint64_t)(x1-x0+1)*(uint64_t)(y1-y0+1);if(cell_n>MAX_CELLS_PER_ITEM){overflow[overflow_n++]=i;continue;}
  for(y=(unsigned)y0;y<=(unsigned)y1;++y)for(x=(unsigned)x0;x<=(unsigned)x1;++x){
   unsigned cell=y*GRID_SIDE+x;if(cells[cell][0]==0&&cells[cell][1]==0)touched[touched_n++]=cell;
   cells[cell][i/64u]|=(uint64_t)1u<<(i%64u);
  }
 }
 for(i=0;i<touched_n;++i){unsigned a,z,cell=touched[i];for(a=0;a<ITEM_COUNT;++a){
  if((cells[cell][a/64u]&((uint64_t)1u<<(a%64u)))==0)continue;
  for(z=a+1;z<ITEM_COUNT;++z)if((cells[cell][z/64u]&((uint64_t)1u<<(z%64u)))!=0&&!pairs[a][z]){pairs[a][z]=1u;++n;}
 }}
 /* Out-of-grid and oversized objects use a bounded, conservative all-pairs fallback. */
 for(i=0;i<overflow_n;++i){unsigned a=overflow[i],z;for(z=0;z<ITEM_COUNT;++z)if(a!=z){
  unsigned lo=a<z?a:z,hi=a<z?z:a;if(!pairs[lo][hi]){pairs[lo][hi]=1u;++n;}
 }}
 return n;
}
static void generate(Box b[ITEM_COUNT],unsigned mode){
 unsigned i;for(i=0;i<ITEM_COUNT;++i){int32_t x,y,w,h;
  if(mode==0){x=(int32_t)i*60-3800;y=(int32_t)(i%11u)*180-900;w=24;h=24;}
  else if(mode==1){x=random_range(-700,700);y=random_range(-700,700);w=random_range(24,120);h=random_range(24,120);}
  else if(mode==2){x=random_range(-300,300);y=random_range(-300,300);w=900;h=900;}
  else{x=random_range(-3500,3500);y=random_range(-3500,3500);w=(i%5u==0)?2600:random_range(40,180);h=(i%5u==0)?2600:random_range(40,180);}
  b[i].min_x=x;b[i].min_y=y;b[i].max_x=x+w;b[i].max_y=y+h;
 }
}
static double elapsed_ms(clock_t a,clock_t z){return 1000.0*(double)(z-a)/(double)CLOCKS_PER_SEC;}
static Metrics benchmark(const Box b[ITEM_COUNT],int grid,unsigned char pairs[ITEM_COUNT][ITEM_COUNT]){
 unsigned i;clock_t start=clock();uint32_t sum=0;Metrics m;
 for(i=0;i<REPEATS;++i)sum+=grid?grid_candidates(b,pairs):sweep_candidates(b,pairs);
 m.candidates=sum/REPEATS;m.overlaps=count_overlaps(b);m.milliseconds=elapsed_ms(start,clock());assert(m.candidates>=m.overlaps);return m;
}
int main(void){
 static const char*names[]={ "sparse","clustered","dense","large-spanning" };unsigned mode,i,j;
 puts("MUNGIL RUN54 broad-phase research benchmark (128 items, 100 repeats)");
 puts("distribution,overlaps,sap_candidates,grid_candidates,sap_ms,grid_ms");
 for(mode=0;mode<4;++mode){Box b[ITEM_COUNT];unsigned char sap_pairs[ITEM_COUNT][ITEM_COUNT],grid_pairs[ITEM_COUNT][ITEM_COUNT];Metrics sap,grid;generate(b,mode);sap=benchmark(b,0,sap_pairs);grid=benchmark(b,1,grid_pairs);
  printf("%s,%u,%u,%u,%.3f,%.3f\n",names[mode],sap.overlaps,sap.candidates,grid.candidates,sap.milliseconds,grid.milliseconds);
  for(i=0;i<ITEM_COUNT;++i)for(j=i+1;j<ITEM_COUNT;++j)if(overlaps(&b[i],&b[j])&&(!sap_pairs[i][j]||!grid_pairs[i][j])){fprintf(stderr,"false-negative candidate: %s pair %u,%u\\n",names[mode],i,j);return 4;}
 }
 return 0;
}
