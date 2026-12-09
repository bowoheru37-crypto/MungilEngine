#include "mungil/geometry2d.h"
#include <float.h>
#include <math.h>

static int finite2(const MungilVec2 *v) {
    return v != NULL && isfinite(v->x) && isfinite(v->y);
}
static int to_float2(double v, float *out) {
    if (!isfinite(v) || v > (double)FLT_MAX || v < -(double)FLT_MAX) return 0;
    *out = (float)v;
    return isfinite(*out);
}
static double cross2(double ax, double ay, double bx, double by) {
    return ax * by - ay * bx;
}
static double orient2(const MungilVec2 *a, const MungilVec2 *b, const MungilVec2 *c) {
    return cross2((double)b->x-a->x, (double)b->y-a->y,
                  (double)c->x-a->x, (double)c->y-a->y);
}
static double scale_epsilon2(const MungilVec2 *a, const MungilVec2 *b, const MungilVec2 *c) {
    double scale = 1.0;
    const double values[6] = {fabs((double)a->x),fabs((double)a->y),
        fabs((double)b->x),fabs((double)b->y),fabs((double)c->x),fabs((double)c->y)};
    unsigned i;
    for (i=0u;i<6u;++i) if (values[i] > scale) scale=values[i];
    return MUNGIL_GEOMETRY2D_EPSILON * scale * scale;
}
static int point_on_segment2(const MungilVec2 *p,const MungilVec2 *a,const MungilVec2 *b) {
    double eps=scale_epsilon2(p,a,b);
    if (fabs(orient2(a,b,p)) > eps) return 0;
    return (double)p->x >= fmin((double)a->x,b->x)-sqrt(eps) &&
           (double)p->x <= fmax((double)a->x,b->x)+sqrt(eps) &&
           (double)p->y >= fmin((double)a->y,b->y)-sqrt(eps) &&
           (double)p->y <= fmax((double)a->y,b->y)+sqrt(eps);
}
MungilStatus mungil_vec2_add(const MungilVec2 *a,const MungilVec2 *b,MungilVec2 *out) {
    MungilVec2 r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(a)||!finite2(b))return MUNGIL_ERR_RANGE;
    if(!to_float2((double)a->x+b->x,&r.x)||!to_float2((double)a->y+b->y,&r.y))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec2_sub(const MungilVec2 *a,const MungilVec2 *b,MungilVec2 *out) {
    MungilVec2 r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(a)||!finite2(b))return MUNGIL_ERR_RANGE;
    if(!to_float2((double)a->x-b->x,&r.x)||!to_float2((double)a->y-b->y,&r.y))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec2_dot(const MungilVec2 *a,const MungilVec2 *b,float *out) {
    float r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(a)||!finite2(b)||!to_float2((double)a->x*b->x+(double)a->y*b->y,&r))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec2_cross(const MungilVec2 *a,const MungilVec2 *b,float *out) {
    float r;
    if(!a||!b||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(a)||!finite2(b)||!to_float2(cross2(a->x,a->y,b->x,b->y),&r))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec2_length(const MungilVec2 *v,float *out) {
    float r;
    if(!v||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(v)||!to_float2(hypot((double)v->x,(double)v->y),&r))return MUNGIL_ERR_RANGE;
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_vec2_normalize(const MungilVec2 *v,MungilVec2 *out) {
    double length;MungilVec2 r;
    if(!v||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(v))return MUNGIL_ERR_RANGE;
    length=hypot((double)v->x,(double)v->y);
    if(!isfinite(length)||length<=MUNGIL_GEOMETRY2D_EPSILON)return MUNGIL_ERR_RANGE;
    r.x=(float)((double)v->x/length);r.y=(float)((double)v->y/length);
    *out=r;return MUNGIL_OK;
}
MungilStatus mungil_segment2_closest_point(const MungilSegment2 *s,const MungilVec2 *p,
                                            MungilVec2 *out,float *out_t) {
    double dx,dy,denom,t;MungilVec2 r;
    if(!s||!p||!out||!out_t)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(&s->a)||!finite2(&s->b)||!finite2(p))return MUNGIL_ERR_RANGE;
    dx=(double)s->b.x-s->a.x;dy=(double)s->b.y-s->a.y;denom=dx*dx+dy*dy;
    if(!isfinite(denom))return MUNGIL_ERR_RANGE;
    t=denom<=MUNGIL_GEOMETRY2D_EPSILON?0.0:
      (((double)p->x-s->a.x)*dx+((double)p->y-s->a.y)*dy)/denom;
    if(t<0.0)t=0.0;else if(t>1.0)t=1.0;
    if(!to_float2((double)s->a.x+t*dx,&r.x)||!to_float2((double)s->a.y+t*dy,&r.y))return MUNGIL_ERR_RANGE;
    *out=r;*out_t=(float)t;return MUNGIL_OK;
}
MungilStatus mungil_segment2_intersect(const MungilSegment2 *a,const MungilSegment2 *b,
                                        uint8_t *hit,MungilVec2 *point,float *out_t,float *out_u) {
    double rx,ry,sx,sy,qpx,qpy,denom,t,u,eps;MungilVec2 p;uint8_t h=0u;
    if(!a||!b||!hit||!point||!out_t||!out_u)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(&a->a)||!finite2(&a->b)||!finite2(&b->a)||!finite2(&b->b))return MUNGIL_ERR_RANGE;
    rx=(double)a->b.x-a->a.x;ry=(double)a->b.y-a->a.y;
    sx=(double)b->b.x-b->a.x;sy=(double)b->b.y-b->a.y;
    qpx=(double)b->a.x-a->a.x;qpy=(double)b->a.y-a->a.y;
    denom=cross2(rx,ry,sx,sy);eps=scale_epsilon2(&a->a,&a->b,&b->a);
    if(fabs(denom)<=eps) {
        if(fabs(cross2(qpx,qpy,rx,ry))<=eps) {
            if(point_on_segment2(&a->a,&b->a,&b->b)) p=a->a;
            else if(point_on_segment2(&b->a,&a->a,&a->b)) p=b->a;
            else if(point_on_segment2(&a->b,&b->a,&b->b)) p=a->b;
            else if(point_on_segment2(&b->b,&a->a,&a->b)) p=b->b;
            else { *hit=0u;*point=(MungilVec2){0.0f,0.0f};*out_t=0.0f;*out_u=0.0f;return MUNGIL_OK; }
            if(fabs(rx)>=fabs(ry))t=fabs(rx)>MUNGIL_GEOMETRY2D_EPSILON?((double)p.x-a->a.x)/rx:0.0;
            else t=fabs(ry)>MUNGIL_GEOMETRY2D_EPSILON?((double)p.y-a->a.y)/ry:0.0;
            if(fabs(sx)>=fabs(sy))u=fabs(sx)>MUNGIL_GEOMETRY2D_EPSILON?((double)p.x-b->a.x)/sx:0.0;
            else u=fabs(sy)>MUNGIL_GEOMETRY2D_EPSILON?((double)p.y-b->a.y)/sy:0.0;
            if(u<0.0)u=0.0;\n            if(u>1.0)u=1.0;\n            h=1u;
        } else { *hit=0u;*point=(MungilVec2){0.0f,0.0f};*out_t=0.0f;*out_u=0.0f;return MUNGIL_OK; }
    } else {
        t=cross2(qpx,qpy,sx,sy)/denom;u=cross2(qpx,qpy,rx,ry)/denom;
        if(t < -1e-12 || t > 1.0+1e-12 || u < -1e-12 || u > 1.0+1e-12) {
            *hit=0u;*point=(MungilVec2){0.0f,0.0f};*out_t=0.0f;*out_u=0.0f;return MUNGIL_OK;
        }
        if(t<0.0)t=0.0;else if(t>1.0)t=1.0;
        if(u<0.0)u=0.0;else if(u>1.0)u=1.0;
        if(!to_float2((double)a->a.x+t*rx,&p.x)||!to_float2((double)a->a.y+t*ry,&p.y))return MUNGIL_ERR_RANGE;
        h=1u;
    }
    *hit=h;*point=p;*out_t=(float)t;*out_u=(float)u;return MUNGIL_OK;
}
MungilStatus mungil_aabb2_validate(const MungilAabb2 *b) {
    if(!b)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(&b->min)||!finite2(&b->max)||b->min.x>b->max.x||b->min.y>b->max.y)return MUNGIL_ERR_RANGE;
    return MUNGIL_OK;
}
MungilStatus mungil_aabb2_overlaps(const MungilAabb2 *a,const MungilAabb2 *b,uint8_t *out) {
    MungilStatus s;
    if(!out)return MUNGIL_ERR_ARGUMENT;
    s=mungil_aabb2_validate(a);if(s!=MUNGIL_OK)return s;
    s=mungil_aabb2_validate(b);if(s!=MUNGIL_OK)return s;
    *out=(uint8_t)(a->min.x<=b->max.x&&a->max.x>=b->min.x&&a->min.y<=b->max.y&&a->max.y>=b->min.y);
    return MUNGIL_OK;
}
MungilStatus mungil_circle2_validate(const MungilCircle2 *c) {
    if(!c)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(&c->center)||!isfinite(c->radius)||c->radius<0.0f)return MUNGIL_ERR_RANGE;
    return MUNGIL_OK;
}
MungilStatus mungil_circle2_contains(const MungilCircle2 *c,const MungilVec2 *p,uint8_t *out) {
    MungilStatus s;double dx,dy,r;
    if(!p||!out)return MUNGIL_ERR_ARGUMENT;
    s=mungil_circle2_validate(c);if(s!=MUNGIL_OK)return s;
    if(!finite2(p))return MUNGIL_ERR_RANGE;
    dx=(double)p->x-c->center.x;dy=(double)p->y-c->center.y;r=c->radius;
    *out=(uint8_t)(dx*dx+dy*dy<=r*r);return MUNGIL_OK;
}
MungilStatus mungil_circle2_overlaps(const MungilCircle2 *a,const MungilCircle2 *b,uint8_t *out) {
    MungilStatus s;double dx,dy,r;
    if(!out)return MUNGIL_ERR_ARGUMENT;
    s=mungil_circle2_validate(a);if(s!=MUNGIL_OK)return s;
    s=mungil_circle2_validate(b);if(s!=MUNGIL_OK)return s;
    dx=(double)a->center.x-b->center.x;dy=(double)a->center.y-b->center.y;r=(double)a->radius+b->radius;
    *out=(uint8_t)(dx*dx+dy*dy<=r*r);return MUNGIL_OK;
}
MungilStatus mungil_polygon2_signed_area(const float *xy,uint32_t n,double *out) {
    double sum=0.0;uint32_t i;
    if(!xy||!out)return MUNGIL_ERR_ARGUMENT;
    if(n<3u||n>MUNGIL_GEOMETRY2D_MAX_POLYGON_VERTICES)return MUNGIL_ERR_RANGE;
    for(i=0u;i<n;++i) {
        uint32_t j=(i+1u)%n;double x=xy[2u*i],y=xy[2u*i+1u],nx=xy[2u*j],ny=xy[2u*j+1u];
        if(!isfinite(x)||!isfinite(y)||!isfinite(nx)||!isfinite(ny))return MUNGIL_ERR_RANGE;
        sum+=x*ny-nx*y;
    }
    if(!isfinite(sum))return MUNGIL_ERR_RANGE;
    *out=sum*0.5;return MUNGIL_OK;
}
MungilStatus mungil_polygon2_contains_point(const float *xy,uint32_t n,const MungilVec2 *p,uint8_t *out) {
    uint32_t i,j;int inside=0;MungilVec2 a,b;
    if(!xy||!p||!out)return MUNGIL_ERR_ARGUMENT;
    if(!finite2(p)||n<3u||n>MUNGIL_GEOMETRY2D_MAX_POLYGON_VERTICES)return MUNGIL_ERR_RANGE;
    for(i=0u,j=n-1u;i<n;j=i++) {
        a.x=xy[2u*j];a.y=xy[2u*j+1u];b.x=xy[2u*i];b.y=xy[2u*i+1u];
        if(!finite2(&a)||!finite2(&b))return MUNGIL_ERR_RANGE;
        if(point_on_segment2(p,&a,&b)){*out=1u;return MUNGIL_OK;}
        if(((b.y>p->y)!=(a.y>p->y)) &&
           ((double)p->x < ((double)a.x-b.x)*((double)p->y-b.y)/((double)a.y-b.y)+b.x))inside=!inside;
    }
    *out=(uint8_t)(inside?1u:0u);return MUNGIL_OK;
}
