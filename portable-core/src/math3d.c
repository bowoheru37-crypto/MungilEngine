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
    if(magnitude==0.0)return MUNGIL_ERR_RANGE;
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
    if(m==0.0)return MUNGIL_ERR_RANGE;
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


/* RUN106: bounded, allocation-free geometry queries. */
static int finite_ray3(const MungilRay3 *ray) {
    return ray && finite3(&ray->origin) && finite3(&ray->direction) &&
           (ray->direction.x != 0.0f || ray->direction.y != 0.0f || ray->direction.z != 0.0f);
}

MungilStatus mungil_ray3_intersect_aabb(
    const MungilRay3 *ray, const MungilAabb3 *bounds, uint8_t *out_hit, float *out_distance
) {
    double t_min = 0.0, t_max = DBL_MAX;
    const double origin[3] = {ray ? ray->origin.x : 0.0, ray ? ray->origin.y : 0.0, ray ? ray->origin.z : 0.0};
    const double direction[3] = {ray ? ray->direction.x : 0.0, ray ? ray->direction.y : 0.0, ray ? ray->direction.z : 0.0};
    const double lower[3] = {bounds ? bounds->min.x : 0.0, bounds ? bounds->min.y : 0.0, bounds ? bounds->min.z : 0.0};
    const double upper[3] = {bounds ? bounds->max.x : 0.0, bounds ? bounds->max.y : 0.0, bounds ? bounds->max.z : 0.0};
    unsigned axis;
    uint8_t hit;
    float distance = 0.0f;
    MungilStatus status;

    if (!ray || !bounds || !out_hit || !out_distance) return MUNGIL_ERR_ARGUMENT;
    if (!finite_ray3(ray)) return MUNGIL_ERR_RANGE;
    status = mungil_aabb3_validate(bounds);
    if (status != MUNGIL_OK) return status;

    for (axis = 0u; axis < 3u; ++axis) {
        if (direction[axis] == 0.0) {
            if (origin[axis] < lower[axis] || origin[axis] > upper[axis]) {
                t_min = DBL_MAX;
                break;
            }
        } else {
            double t1 = (lower[axis] - origin[axis]) / direction[axis];
            double t2 = (upper[axis] - origin[axis]) / direction[axis];
            double swap;
            if (t1 > t2) { swap = t1; t1 = t2; t2 = swap; }
            if (t1 > t_min) t_min = t1;
            if (t2 < t_max) t_max = t2;
            if (t_min > t_max) { t_min = DBL_MAX; break; }
        }
    }
    hit = (uint8_t)(t_min != DBL_MAX && t_max >= 0.0);
    if (hit && !to_float(t_min, &distance)) return MUNGIL_ERR_RANGE;
    *out_hit = hit;
    *out_distance = hit ? distance : 0.0f;
    return MUNGIL_OK;
}

MungilStatus mungil_ray3_intersect_triangle(
    const MungilRay3 *ray, const MungilVec3 *a, const MungilVec3 *b, const MungilVec3 *c,
    uint8_t *out_hit, float *out_distance, float *out_u, float *out_v
) {
    double e1[3], e2[3], p[3], q[3], tvec[3];
    double determinant, inverse, u, v, t;
    double dx, dy, dz;
    float distance_f, u_f, v_f;
    if (!ray || !a || !b || !c || !out_hit || !out_distance || !out_u || !out_v)
        return MUNGIL_ERR_ARGUMENT;
    if (!finite_ray3(ray) || !finite3(a) || !finite3(b) || !finite3(c)) return MUNGIL_ERR_RANGE;

    e1[0]=(double)b->x-a->x; e1[1]=(double)b->y-a->y; e1[2]=(double)b->z-a->z;
    e2[0]=(double)c->x-a->x; e2[1]=(double)c->y-a->y; e2[2]=(double)c->z-a->z;
    dx=ray->direction.x; dy=ray->direction.y; dz=ray->direction.z;
    p[0]=dy*e2[2]-dz*e2[1]; p[1]=dz*e2[0]-dx*e2[2]; p[2]=dx*e2[1]-dy*e2[0];
    determinant=e1[0]*p[0]+e1[1]*p[1]+e1[2]*p[2];
    if (!isfinite(determinant)) return MUNGIL_ERR_RANGE;
    if (determinant == 0.0) {
        *out_hit=0u; *out_distance=0.0f; *out_u=0.0f; *out_v=0.0f;
        return MUNGIL_OK;
    }
    inverse=1.0/determinant;
    tvec[0]=(double)ray->origin.x-a->x;
    tvec[1]=(double)ray->origin.y-a->y;
    tvec[2]=(double)ray->origin.z-a->z;
    u=(tvec[0]*p[0]+tvec[1]*p[1]+tvec[2]*p[2])*inverse;
    q[0]=tvec[1]*e1[2]-tvec[2]*e1[1];
    q[1]=tvec[2]*e1[0]-tvec[0]*e1[2];
    q[2]=tvec[0]*e1[1]-tvec[1]*e1[0];
    v=(dx*q[0]+dy*q[1]+dz*q[2])*inverse;
    t=(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])*inverse;
    if (!isfinite(u) || !isfinite(v) || !isfinite(t)) return MUNGIL_ERR_RANGE;
    if (u < 0.0 || v < 0.0 || u+v > 1.0 || t < 0.0) {
        *out_hit=0u; *out_distance=0.0f; *out_u=0.0f; *out_v=0.0f;
        return MUNGIL_OK;
    }
    if (!to_float(t,&distance_f) || !to_float(u,&u_f) || !to_float(v,&v_f))
        return MUNGIL_ERR_RANGE;
    *out_hit=1u; *out_distance=distance_f; *out_u=u_f; *out_v=v_f;
    return MUNGIL_OK;
}

static MungilStatus normalize_plane(double a, double b, double c, double d, MungilPlane3 *out) {
    double magnitude = fmax(fabs(a), fmax(fabs(b), fabs(c)));
    double x, y, z, length;
    MungilPlane3 result;
    if (!isfinite(a) || !isfinite(b) || !isfinite(c) || !isfinite(d) || magnitude == 0.0)
        return MUNGIL_ERR_RANGE;
    x=a/magnitude; y=b/magnitude; z=c/magnitude;
    length=sqrt(x*x+y*y+z*z);
    if (!isfinite(length) || length == 0.0) return MUNGIL_ERR_RANGE;
    if (!to_float(x/length,&result.normal.x) ||
        !to_float(y/length,&result.normal.y) ||
        !to_float(z/length,&result.normal.z) ||
        !to_float((d/magnitude)/length,&result.d)) return MUNGIL_ERR_RANGE;
    *out=result;
    return MUNGIL_OK;
}

MungilStatus mungil_frustum3_from_matrix(const MungilMat4 *matrix, MungilFrustum3 *out_frustum) {
    MungilFrustum3 result;
    double rows[4][4];
    MungilStatus status;
    unsigned row,col;
    if (!matrix || !out_frustum) return MUNGIL_ERR_ARGUMENT;
    for (row=0u;row<4u;++row) for (col=0u;col<4u;++col) {
        float value=matrix->m[col*4u+row];
        if (!isfinite(value)) return MUNGIL_ERR_RANGE;
        rows[row][col]=value;
    }
#define MUNGIL_EXTRACT_PLANE(index, sign, axis) \
    status=normalize_plane(rows[3][0]+(sign)*rows[axis][0], rows[3][1]+(sign)*rows[axis][1], \
                           rows[3][2]+(sign)*rows[axis][2], rows[3][3]+(sign)*rows[axis][3], \
                           &result.planes[index]); \
    if (status != MUNGIL_OK) return status
    MUNGIL_EXTRACT_PLANE(MUNGIL_FRUSTUM_LEFT, 1.0, 0u);
    MUNGIL_EXTRACT_PLANE(MUNGIL_FRUSTUM_RIGHT, -1.0, 0u);
    MUNGIL_EXTRACT_PLANE(MUNGIL_FRUSTUM_BOTTOM, 1.0, 1u);
    MUNGIL_EXTRACT_PLANE(MUNGIL_FRUSTUM_TOP, -1.0, 1u);
    MUNGIL_EXTRACT_PLANE(MUNGIL_FRUSTUM_NEAR, 1.0, 2u);
    MUNGIL_EXTRACT_PLANE(MUNGIL_FRUSTUM_FAR, -1.0, 2u);
#undef MUNGIL_EXTRACT_PLANE
    *out_frustum=result;
    return MUNGIL_OK;
}

MungilStatus mungil_frustum3_intersects_aabb(
    const MungilFrustum3 *frustum, const MungilAabb3 *bounds, uint8_t *out_intersects
) {
    unsigned i;
    MungilStatus status;
    uint8_t intersects=1u;
    if (!frustum || !bounds || !out_intersects) return MUNGIL_ERR_ARGUMENT;
    status=mungil_aabb3_validate(bounds);
    if (status != MUNGIL_OK) return status;
    /* Validate every plane before classification, so malformed trailing planes cannot
     * be hidden by an earlier plane that already rejects the box. */
    for (i=0u;i<6u;++i) {
        const MungilPlane3 *plane=&frustum->planes[i];
        if (!finite3(&plane->normal) || !isfinite(plane->d) ||
            (plane->normal.x==0.0f && plane->normal.y==0.0f && plane->normal.z==0.0f))
            return MUNGIL_ERR_RANGE;
    }
    for (i=0u;i<6u;++i) {
        const MungilPlane3 *plane=&frustum->planes[i];
        MungilVec3 positive;
        double distance;
        positive.x=plane->normal.x >= 0.0f ? bounds->max.x : bounds->min.x;
        positive.y=plane->normal.y >= 0.0f ? bounds->max.y : bounds->min.y;
        positive.z=plane->normal.z >= 0.0f ? bounds->max.z : bounds->min.z;
        distance=(double)plane->normal.x*positive.x+
                 (double)plane->normal.y*positive.y+
                 (double)plane->normal.z*positive.z+plane->d;
        if (!isfinite(distance)) return MUNGIL_ERR_RANGE;
        if (distance < 0.0) { intersects=0u; break; }
    }
    *out_intersects=intersects;
    return MUNGIL_OK;
}
