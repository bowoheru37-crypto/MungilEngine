#include "mungil/math3d.h"
#include <math.h>
#include <float.h>

static int finite3(const MungilVec3 *v) {
    return v && isfinite(v->x) && isfinite(v->y) && isfinite(v->z);
}
static int finite4(const MungilQuat *q) {
    return q && isfinite(q->x) && isfinite(q->y) && isfinite(q->z) && isfinite(q->w);
}
static int to_float(double value, float *out) {
    if (!isfinite(value) || value > (double)FLT_MAX || value < -(double)FLT_MAX) return 0;
    *out = (float)value;
    return isfinite(*out);
}
MungilStatus mungil_vec3_add(const MungilVec3 *a,const MungilVec3 *b,MungilVec3 *out) {
    MungilVec3 r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(a)||!finite3(b))return MUNGIL_ERR_RANGE;
    if(!to_float((double)a->x+b->x,&r.x)||!to_float((double)a->y+b->y,&r.y)||
       !to_float((double)a->z+b->z,&r.z))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec3_sub(const MungilVec3 *a,const MungilVec3 *b,MungilVec3 *out) {
    MungilVec3 r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(a)||!finite3(b))return MUNGIL_ERR_RANGE;
    if(!to_float((double)a->x-b->x,&r.x)||!to_float((double)a->y-b->y,&r.y)||
       !to_float((double)a->z-b->z,&r.z))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec3_scale(const MungilVec3 *v,float scale,MungilVec3 *out) {
    MungilVec3 r;
    if(!v||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(v)||!isfinite(scale))return MUNGIL_ERR_RANGE;
    if(!to_float((double)v->x*scale,&r.x)||!to_float((double)v->y*scale,&r.y)||
       !to_float((double)v->z*scale,&r.z))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec3_dot(const MungilVec3 *a,const MungilVec3 *b,float *out) {
    float r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(a)||!finite3(b))return MUNGIL_ERR_RANGE;
    if(!to_float((double)a->x*b->x+(double)a->y*b->y+(double)a->z*b->z,&r))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec3_cross(const MungilVec3 *a,const MungilVec3 *b,MungilVec3 *out) {
    MungilVec3 r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(a)||!finite3(b))return MUNGIL_ERR_RANGE;
    if(!to_float((double)a->y*b->z-(double)a->z*b->y,&r.x)||
       !to_float((double)a->z*b->x-(double)a->x*b->z,&r.y)||
       !to_float((double)a->x*b->y-(double)a->y*b->x,&r.z))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec3_normalize(const MungilVec3 *v,MungilVec3 *out) {
    double x,y,z,magnitude,length;
    MungilVec3 r;
    if(!v||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(v))return MUNGIL_ERR_RANGE;
    x=fabs((double)v->x);y=fabs((double)v->y);z=fabs((double)v->z);
    magnitude=fmax(x,fmax(y,z));
    if(magnitude<=1e-30)return MUNGIL_ERR_RANGE;
    x=(double)v->x/magnitude;y=(double)v->y/magnitude;z=(double)v->z/magnitude;
    length=sqrt(x*x+y*y+z*z);
    if(!isfinite(length)||length<=0.0)return MUNGIL_ERR_RANGE;
    r.x=(float)(x/length);r.y=(float)(y/length);r.z=(float)(z/length);
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_quat_normalize(const MungilQuat *q,MungilQuat *out) {
    double m,x,y,z,w,length;MungilQuat r;
    if(!q||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite4(q))return MUNGIL_ERR_RANGE;
    m=fmax(fmax(fabs((double)q->x),fabs((double)q->y)),
           fmax(fabs((double)q->z),fabs((double)q->w)));
    if(m<=1e-30)return MUNGIL_ERR_RANGE;
    x=q->x/m;y=q->y/m;z=q->z/m;w=q->w/m;
    length=sqrt(x*x+y*y+z*z+w*w);
    if(!isfinite(length)||length<=0.0)return MUNGIL_ERR_RANGE;
    r.x=(float)(x/length);r.y=(float)(y/length);r.z=(float)(z/length);r.w=(float)(w/length);
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_quat_multiply(const MungilQuat *a,const MungilQuat *b,MungilQuat *out) {
    MungilQuat r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite4(a)||!finite4(b))return MUNGIL_ERR_RANGE;
    if(!to_float((double)a->w*b->x+(double)a->x*b->w+(double)a->y*b->z-(double)a->z*b->y,&r.x)||
       !to_float((double)a->w*b->y-(double)a->x*b->z+(double)a->y*b->w+(double)a->z*b->x,&r.y)||
       !to_float((double)a->w*b->z+(double)a->x*b->y-(double)a->y*b->x+(double)a->z*b->w,&r.z)||
       !to_float((double)a->w*b->w-(double)a->x*b->x-(double)a->y*b->y-(double)a->z*b->z,&r.w))
        return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_mat4_identity(MungilMat4 *out) {
    MungilMat4 r;unsigned i;
    if(!out)return MUNGIL_ERR_ARGUMENT;
    for(i=0;i<16u;++i)r.m[i]=0.0f;
    r.m[0]=r.m[5]=r.m[10]=r.m[15]=1.0f;*out=r;return MUNGIL_OK;
}
MungilStatus mungil_mat4_multiply(const MungilMat4 *a,const MungilMat4 *b,MungilMat4 *out) {
    MungilMat4 r;unsigned row,col,k;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    for(row=0;row<4u;++row)for(col=0;col<4u;++col){
        double sum=0.0;
        for(k=0;k<4u;++k){
            float av=a->m[k*4u+row],bv=b->m[col*4u+k];
            if(!isfinite(av)||!isfinite(bv))return MUNGIL_ERR_RANGE;
            sum+=(double)av*(double)bv;
        }
        if(!to_float(sum,&r.m[col*4u+row]))return MUNGIL_ERR_RANGE;
    }
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_mat4_from_transform(const MungilVec3 *t,const MungilQuat *q,
                                         const MungilVec3 *s,MungilMat4 *out) {
    MungilQuat n;MungilMat4 r;
    double x,y,z,w;
    if(!t||!q||!s||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(t)||!finite3(s))return MUNGIL_ERR_RANGE;
    if(mungil_quat_normalize(q,&n)!=MUNGIL_OK)return MUNGIL_ERR_RANGE;
    x=n.x;y=n.y;z=n.z;w=n.w;
    r.m[0]=(float)((1.0-2.0*(y*y+z*z))*s->x);
    r.m[1]=(float)((2.0*(x*y+z*w))*s->x);
    r.m[2]=(float)((2.0*(x*z-y*w))*s->x);r.m[3]=0.0f;
    r.m[4]=(float)((2.0*(x*y-z*w))*s->y);
    r.m[5]=(float)((1.0-2.0*(x*x+z*z))*s->y);
    r.m[6]=(float)((2.0*(y*z+x*w))*s->y);r.m[7]=0.0f;
    r.m[8]=(float)((2.0*(x*z+y*w))*s->z);
    r.m[9]=(float)((2.0*(y*z-x*w))*s->z);
    r.m[10]=(float)((1.0-2.0*(x*x+y*y))*s->z);r.m[11]=0.0f;
    r.m[12]=t->x;r.m[13]=t->y;r.m[14]=t->z;r.m[15]=1.0f;
    {unsigned i;for(i=0;i<16u;++i)if(!isfinite(r.m[i]))return MUNGIL_ERR_RANGE;}
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_mat4_perspective(float fov,float aspect,float near_plane,float far_plane,MungilMat4 *out) {
    MungilMat4 r;double tangent,f,depth;
    if(!out)return MUNGIL_ERR_ARGUMENT;
    if(!isfinite(fov)||!isfinite(aspect)||!isfinite(near_plane)||!isfinite(far_plane)||
       fov<=0.0f||fov>=3.1415926f||aspect<=0.0f||near_plane<=0.0f||far_plane<=near_plane)
        return MUNGIL_ERR_RANGE;
    tangent=tan((double)fov*0.5);depth=(double)near_plane-(double)far_plane;
    if(!isfinite(tangent)||tangent<=1e-12||!isfinite(depth)||depth==0.0)return MUNGIL_ERR_RANGE;
    f=1.0/tangent;
    r.m[0]=(float)(f/(double)aspect);r.m[1]=0.0f;r.m[2]=0.0f;r.m[3]=0.0f;
    r.m[4]=0.0f;r.m[5]=(float)f;r.m[6]=0.0f;r.m[7]=0.0f;
    r.m[8]=0.0f;r.m[9]=0.0f;r.m[10]=(float)(((double)far_plane+near_plane)/depth);r.m[11]=-1.0f;
    r.m[12]=0.0f;r.m[13]=0.0f;r.m[14]=(float)((2.0*(double)far_plane*near_plane)/depth);r.m[15]=0.0f;
    {unsigned i;for(i=0;i<16u;++i)if(!isfinite(r.m[i]))return MUNGIL_ERR_RANGE;}
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_aabb3_validate(const MungilAabb3 *b) {
    if(!b)return MUNGIL_ERR_ARGUMENT;
    if(!finite3(&b->min)||!finite3(&b->max)||b->min.x>b->max.x||
       b->min.y>b->max.y||b->min.z>b->max.z)return MUNGIL_ERR_RANGE;
    return MUNGIL_OK;
}
MungilStatus mungil_aabb3_overlaps(const MungilAabb3 *a,const MungilAabb3 *b,uint8_t *out) {
    MungilStatus status;
    if(!out)return MUNGIL_ERR_ARGUMENT;
    status=mungil_aabb3_validate(a);if(status!=MUNGIL_OK)return status;
    status=mungil_aabb3_validate(b);if(status!=MUNGIL_OK)return status;
    *out=(uint8_t)(a->min.x<b->max.x&&a->max.x>b->min.x&&
                   a->min.y<b->max.y&&a->max.y>b->min.y&&
                   a->min.z<b->max.z&&a->max.z>b->min.z);
    return MUNGIL_OK;
}
