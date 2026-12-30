//! Conservative rejection for nonlinear CCD on compound robots and field meshes.
//! Only discard separated swept bounds. Potential contacts still use Parry's
//! original time-of-impact calculation and penetration rules.
use rapier3d::na::{Isometry3, Vector3};
use rapier3d::parry::bounding_volume::{Aabb, BoundingVolume};
use rapier3d::parry::query::{
    visitors::BoundingVolumeIntersectionsVisitor, ClosestPoints, Contact, DefaultQueryDispatcher,
    NonlinearRigidMotion, QueryDispatcher, ShapeCastHit, ShapeCastOptions, Unsupported,
};
use rapier3d::parry::shape::{Shape, SimdCompositeShape};

pub(super) struct SweptBounds;

fn bounds(m: &NonlinearRigidMotion, s: &dyn Shape, t: f64, duration: f64) -> Aabb {
    let pos = m.position_at_time(t);
    let mut bb = s.compute_aabb(&pos);
    let shift = m.linvel * duration;
    for k in 0..3 {
        bb.mins[k] += shift[k].min(0.);
        bb.maxs[k] += shift[k].max(0.);
    }
    // Every point travels at most radius * angle from its translated
    // start. Include the offset to the actual pivot of an articulated part.
    let spin = m.angvel.norm() * duration;
    if spin > 0. {
        let sphere = s.compute_local_bounding_sphere();
        let reach = (sphere.center - m.local_center).norm() + sphere.radius;
        bb.loosen(spin * reach);
    }
    // One micrometre of slack for touching surfaces.
    bb.loosened(1e-6)
}

// The Parry visitor uses a sphere cast at every BVH node. A long panel or
// floor triangle has a much larger sphere than its box. Clip the traversal
// against a single conservative query box in the tree's local frame.
fn composite_cast(
    tree: &dyn SimdCompositeShape,
    motion: &NonlinearRigidMotion,
    other: &dyn Shape,
    path: &NonlinearRigidMotion,
    interval: (f64, f64),
    stop: bool,
) -> Option<ShapeCastHit> {
    let (start, end) = interval;
    let dt = end - start;
    let pose = motion.position_at_time(start);
    let mut query = other.compute_aabb(&pose.inv_mul(&path.position_at_time(start)));
    let delta = pose.rotation.inverse() * ((path.linvel - motion.linvel) * dt);
    for i in 0..3 {
        query.mins[i] += delta[i].min(0.);
        query.maxs[i] += delta[i].max(0.);
    }
    // Start in the tree's translating, nonrotating frame. Bound both
    // rotations by arc length about the actual (possibly offset) pivot.
    let mut padding = 1e-6;
    if path.angvel.norm_squared() > 0. {
        let sphere = other.compute_local_bounding_sphere();
        padding +=
            path.angvel.norm() * dt * ((sphere.center - path.local_center).norm() + sphere.radius);
    }
    if motion.angvel.norm_squared() > 0. {
        let root = tree.qbvh().root_aabb();
        padding += motion.angvel.norm()
            * dt
            * ((root.center() - motion.local_center).norm() + root.half_extents().norm());
    }
    // CCD needs the earliest impact. Recurse into overlapping parts only,
    // retaining both rigid motions and the full interval at every leaf.
    let mut first: Option<ShapeCastHit> = None;
    let mut visit = BoundingVolumeIntersectionsVisitor::new(&query.loosened(padding), |&id| {
        tree.map_part_at(id, &mut |local, part, _| {
            let sub = local.map_or(*motion, |p| motion.prepend(*p));
            if let Ok(Some(hit)) =
                SweptBounds.cast_shapes_nonlinear(&sub, part, path, other, start, end, stop)
            {
                if first
                    .as_ref()
                    .is_none_or(|h| hit.time_of_impact < h.time_of_impact)
                {
                    first = Some(local.map_or(hit, |p| hit.transform1_by(p)));
                }
            }
        });
        first.as_ref().is_none_or(|h| h.time_of_impact > start)
    });
    tree.qbvh().traverse_depth_first(&mut visit);
    first
}

impl QueryDispatcher for SweptBounds {
    fn cast_shapes_nonlinear(
        &self,
        ma: &NonlinearRigidMotion,
        a: &dyn Shape,
        mb: &NonlinearRigidMotion,
        b: &dyn Shape,
        start: f64,
        end: f64,
        stop: bool,
    ) -> Result<Option<ShapeCastHit>, Unsupported> {
        if !bounds(ma, a, start, end - start).intersects(&bounds(mb, b, start, end - start)) {
            return Ok(None);
        }
        // Pass this dispatcher down the same BVH so that each wheel,
        // chassis part and triangle is tested before the expensive cast.
        if let Some(c) = a.as_composite_shape() {
            Ok(composite_cast(c, ma, b, mb, (start, end), stop))
        } else if let Some(c) = b.as_composite_shape() {
            Ok(composite_cast(c, mb, a, ma, (start, end), stop).map(|hit| hit.swapped()))
        } else {
            DefaultQueryDispatcher.cast_shapes_nonlinear(ma, a, mb, b, start, end, stop)
        }
    }
    fn intersection_test(
        &self,
        p: &Isometry3<f64>,
        a: &dyn Shape,
        b: &dyn Shape,
    ) -> Result<bool, Unsupported> {
        DefaultQueryDispatcher.intersection_test(p, a, b)
    }
    fn distance(
        &self,
        p: &Isometry3<f64>,
        a: &dyn Shape,
        b: &dyn Shape,
    ) -> Result<f64, Unsupported> {
        DefaultQueryDispatcher.distance(p, a, b)
    }
    fn contact(
        &self,
        p: &Isometry3<f64>,
        a: &dyn Shape,
        b: &dyn Shape,
        d: f64,
    ) -> Result<Option<Contact>, Unsupported> {
        DefaultQueryDispatcher.contact(p, a, b, d)
    }
    fn closest_points(
        &self,
        p: &Isometry3<f64>,
        a: &dyn Shape,
        b: &dyn Shape,
        d: f64,
    ) -> Result<ClosestPoints, Unsupported> {
        DefaultQueryDispatcher.closest_points(p, a, b, d)
    }
    fn cast_shapes(
        &self,
        p: &Isometry3<f64>,
        v: &Vector3<f64>,
        a: &dyn Shape,
        b: &dyn Shape,
        o: ShapeCastOptions,
    ) -> Result<Option<ShapeCastHit>, Unsupported> {
        DefaultQueryDispatcher.cast_shapes(p, v, a, b, o)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rapier3d::na::Point3;
    use rapier3d::parry::shape::{Ball, Cuboid, SharedShape};
    use std::f64::consts::PI;

    #[test]
    fn offset_rotation_and_translation_stay_in_swept_box() {
        let part = Cuboid::new(Vector3::new(0.2, 0.03, 0.08));
        let motion = NonlinearRigidMotion::new(
            Isometry3::translation(3., -4., 1.),
            Point3::new(0.9, 0., 0.),
            Vector3::new(-2., 1., 0.3),
            Vector3::new(0., 0., PI),
        );
        let envelope = bounds(&motion, &part, 0.1, 0.8);
        for sample in 0..=80 {
            let pose = motion.position_at_time(0.1 + sample as f64 / 100.);
            assert!(envelope.contains(&part.compute_aabb(&pose)));
        }
    }

    #[test]
    fn moving_compounds_keep_first_hit_with_offset_pivots() {
        let chassis = SharedShape::compound(vec![
            (
                Isometry3::translation(-0.06, 0., 0.),
                SharedShape::ball(0.03),
            ),
            (
                Isometry3::translation(0.06, 0., 0.),
                SharedShape::ball(0.03),
            ),
        ]);
        for gap in [0., 0.061] {
            let a = NonlinearRigidMotion::new(
                Isometry3::translation(-0.15, 0., 0.),
                Point3::new(0., -0.18, 0.),
                Vector3::new(6., 0., 0.),
                Vector3::new(0., 0., -8.),
            );
            let b = NonlinearRigidMotion::new(
                Isometry3::translation(0.15, 0., gap),
                Point3::new(0., 0.12, 0.),
                Vector3::new(-7., 0., 0.),
                Vector3::new(0., 0., -5.),
            );
            for (from, to) in [(&a, &b), (&b, &a)] {
                let cast = |dispatcher: &dyn QueryDispatcher| {
                    dispatcher
                        .cast_shapes_nonlinear(
                            from,
                            chassis.as_ref(),
                            to,
                            chassis.as_ref(),
                            0.002,
                            0.02,
                            false,
                        )
                        .unwrap()
                        .map(|hit| hit.time_of_impact)
                };
                let reference = cast(&DefaultQueryDispatcher);
                assert_eq!(reference.is_some(), gap == 0.);
                assert_eq!(cast(&SweptBounds), reference);
            }
        }
    }

    #[test]
    fn fast_compound_crosses_thin_wall_between_endpoints() {
        let hull = SharedShape::compound(vec![
            (Isometry3::identity(), SharedShape::ball(0.025)),
            (Isometry3::translation(0., 1., 0.), SharedShape::ball(0.018)),
        ]);
        let wall = Cuboid::new(Vector3::new(0.001, 0.2, 0.2));
        let fixed = NonlinearRigidMotion::identity();
        let drive = NonlinearRigidMotion::new(
            Isometry3::translation(-0.05, 0., 0.),
            Point3::origin(),
            Vector3::new(12., 0., 0.),
            Vector3::zeros(),
        );
        for reverse in [false, true] {
            let cast = |d: &dyn QueryDispatcher| {
                if reverse {
                    d.cast_shapes_nonlinear(
                        &fixed,
                        &wall,
                        &drive,
                        hull.as_ref(),
                        0.,
                        1. / 120.,
                        false,
                    )
                } else {
                    d.cast_shapes_nonlinear(
                        &drive,
                        hull.as_ref(),
                        &fixed,
                        &wall,
                        0.,
                        1. / 120.,
                        false,
                    )
                }
            };
            let expected = cast(&DefaultQueryDispatcher).unwrap().unwrap();
            let actual = cast(&SweptBounds).unwrap().unwrap();
            assert_eq!(actual.time_of_impact, expected.time_of_impact);
        }
        let far = NonlinearRigidMotion::constant_position(Isometry3::translation(0., 0., 1.));
        assert!(SweptBounds
            .cast_shapes_nonlinear(
                &drive,
                hull.as_ref(),
                &far,
                &Ball::new(0.1),
                0.,
                1. / 120.,
                false
            )
            .unwrap()
            .is_none());
    }
}
