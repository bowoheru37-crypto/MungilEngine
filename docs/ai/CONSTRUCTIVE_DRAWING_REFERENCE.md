# Constructive Drawing Reference Library

## Purpose

This reference library translates established drawing practices into procedural construction rules. It is a learning and synthesis resource, not a style-copying system. The engine should learn reusable principles—gesture, mass, proportion, perspective, anatomy, silhouette, material and composition—rather than reproduce a living artist's signature or a copyrighted illustration.

## Universal drawing sequence

1. **Intent and reference study** — identify the subject, function, species / typology, view, pose, material and explicit constraints.
2. **Gesture / major axis** — establish movement, growth direction, load path or the longest structural axis before drawing contours.
3. **Primary masses** — block the largest volumes using spheres, ellipsoids, boxes, cylinders, wedges and frustums.
4. **Secondary masses** — add attached volumes, joints, branches, openings, supports and appendages.
5. **Perspective and overlap** — orient center lines and cross-contours; determine near / far ordering, foreshortening and ground contact.
6. **Silhouette and negative space** — inspect the outer contour at thumbnail scale and the gaps between limbs, leaves, columns, furniture supports or mechanical parts.
7. **Anatomy / structural logic** — verify joints, growth nodes, load-bearing members, ergonomic relationships and center of gravity.
8. **Surface and material** — add hair, fur, feathers, bark, masonry, fabric, metal, glass, grain or ornament only after construction is stable.
9. **Lighting and value grouping** — establish light direction, form shadow, cast shadow, reflected light and readable value groups.
10. **Detail and validation** — add focal details, then re-check proportions, perspective, silhouette and object function.

## Figure and character construction

### Andrew Loomis — proportion and orientation

Use the cranium sphere plus jaw mass, curved center / brow guides, head-unit proportion estimates, ribcage and pelvis masses, and independent orientation axes. Treat proportion systems as adjustable measuring scaffolds, not mandatory body templates. Keep the head, torso and pelvis aligned to their own 3D rotations.

### Glenn Vilppu — gesture before structure

Use a long line of action and connected C / S / I curves to express force, compression and extension. Hang masses from the gesture instead of forcing a pose into a rigid mannequin. Preserve rhythm through shoulders, pelvis, spine and supporting foot.

### George Bridgman — interlocking masses

Use blocks, wedges and cylinders to show how forms lock, overlap and transfer force. This is particularly useful for hands, feet, shoulders, pelvis, joints and strong foreshortening. A box or wedge should carry its own perspective rather than being treated as a flat symbol.

### Burne Hogarth — dynamic anatomy

Use muscle groups as directional volumes that wrap around the skeleton. Exaggeration is permitted when it clarifies action, tension or scale, but attachment points and joint mechanics must remain coherent.

### Michelangelo / Renaissance figure studies

Study contrapposto, weight-bearing legs, counter-tilted shoulders and pelvis, and the relationship between anatomy and drapery. Convert these observations into balance and pose checks, not fixed idealized body proportions.

## Animal and creature construction

- Begin with a species-specific line of action: spine, neck, tail or wing sweep.
- Block the ribcage / barrel, shoulder girdle and pelvis as separate masses.
- Attach the skull and muzzle / beak using the species' characteristic proportions.
- Add the actual joint chain: shoulder, elbow, wrist / paw; hip, stifle, hock and foot for quadrupeds.
- Separate near and far limbs using overlap and negative space.
- Derive fur, feathers, scales, shell and skin patterns from anatomy and growth direction.
- For fantasy creatures, define locomotion, center of gravity, support polygon and appendage roots before adding decorative horns, wings or extra limbs.

Useful reference traditions: natural-history field sketches, comparative anatomy, animal locomotion studies by Eadweard Muybridge, wildlife gesture drawing and paleontological skeletal reconstructions. Use licensed / public-domain references where source imagery is required.

## Botanical construction

- Start with the growth axis and root-to-canopy proportion.
- Build trunk / stem taper, branching hierarchy and nodes.
- Construct leaves as oriented planes with midrib and vein direction.
- Use phyllotaxis and repeated but varied leaf / petal clusters to avoid mechanical duplication.
- Reserve negative spaces between branches and foliage.
- Vary age, damage, light exposure and growth direction while preserving botanical plausibility.

Useful reference traditions: Leonardo da Vinci's plant studies, botanical illustration, herbarium plates, Japanese botanical prints and field observation. The goal is to understand growth and structure, not to copy a specific plate.

## Architecture and built structures

- Begin with site / ground plane, bounding mass and architectural axis.
- Establish horizon, vanishing points and vertical policy before detailing.
- Divide facades into a consistent structural module.
- Construct foundations, bays, columns, lintels, arches, walls, roof and openings in load-bearing order.
- Use elevation, plan and section logic as complementary views.
- Add ornament, weathering and material variation only after structural rhythm is clear.

Useful traditions: Vitruvian proportion and orders, Renaissance linear perspective, measured architectural drawing, vernacular architecture studies, Gothic structural diagrams and Japanese timber joinery.

## Furniture, products and mechanical objects

- Start from function, contact surfaces, ergonomic scale and the load path.
- Block the primary carcass as boxes / cylinders / turned profiles.
- Add legs, rails, joints, hinges, wheels and handles where they can plausibly connect.
- Check symmetry in object space, not screen space.
- Use orthographic front / side / top views for proportion checks, then perspective for presentation.
- Apply material-specific grain, seams, bevels, reflections and wear after the object reads clearly.

Useful traditions: industrial design sketching, exploded-view drawing, orthographic projection, descriptive geometry, cabinetmaking joinery and product-design marker rendering.

## Composition, shape language and visual storytelling

- **Renaissance composition:** hierarchy, balance, perspective and controlled focal paths.
- **Japanese ukiyo-e:** silhouette, cropping, asymmetry, pattern rhythm and negative space.
- **Art Nouveau:** organic contour, botanical rhythm and integrated ornament.
- **Bauhaus / De Stijl:** reduction to geometric primitives, modular systems and clear visual hierarchy.
- **Cubism:** multiple viewpoints and plane analysis; use as a deliberate stylization mode, not as a perspective error.
- **Impressionism:** value and color grouping before local detail.
- **Expressionism:** controlled distortion to communicate emotion, force and psychological emphasis.
- **Art Deco:** geometric simplification, stepped profiles and material contrast.
- **Pixel art:** cluster discipline, limited palettes, silhouette readability and deliberate pixel-scale value grouping.
- **Low-poly design:** plane hierarchy, controlled edge breaks and topology-aware simplification.



## Prompt-selected construction and visual-quality passes

The current `buildConstructiveDrawingPlan` remains a deterministic planning/prompt-guidance primitive. It does not itself generate a mesh, image or physically simulated cloth. The prompt planner now layers shared visual-direction constraints over the existing category grammar:

- **Art direction:** coherent shape language, intentional asymmetry, real-world structure and one controlled imaginative motif; it explicitly avoids named living-artist imitation and protected-character copying.
- **Value and composition:** thumbnail-scale value grouping, focal hierarchy, negative space, depth separation and camera-aware silhouette.
- **Material and edge response:** define dielectric/conductor behavior and material identity before microtexture; vary edge sharpness by focal and structural importance.
- **Detail budget:** allocate detail according to output resolution and mobile performance constraints.
- **Prompt-selected specialist passes:** face/head, hair, garments, stylized character, MMD interoperability, pixel art, perspective, CAD/parametric drawings, architecture, hands/feet, pose, material study and digital coloring.

Rules are additive and deterministic: the existing subject-category grammar remains the primary construction scaffold, while specialist passes are included only when the bounded prompt contains matching intent. Prompt work is capped at 16,384 characters and seeds must be safe integers. See the regression cases in `src/engine/constructiveDrawing.test.ts`.

**Acceptance boundary:** richer instructions are not proof of correct geometry, anatomy, UVs, cloth simulation or generated-art quality. Each downstream raster/mesh/animation path must validate its own output; measure quality and performance on its actual target.

## Procedural implementation rules

- Keep category classification deterministic, bounded and explainable.
- Store construction plan schema versions with generated provenance.
- Make seed and variation salt explicit; same inputs must replay identically.
- Never allow random detail to violate explicit prompt constraints.
- Run silhouette, proportion, perspective and structural checks before surface detail.
- Use separate quality profiles for thumbnail sprites, high-resolution raster, vector illustration and 3D mesh generation.
- Do not claim that a 2D pixel construction plan creates production-grade 3D geometry, photoreal anatomy or physically simulated materials.
- Profile CPU time and memory on low-end Android; use bounded canvas sizes, primitive counts and cancellation checkpoints.

## Primary study references

- Andrew Loomis, *Figure Drawing for All It's Worth* and *Drawing the Head and Hands*.
- Glenn Vilppu, *The Vilppu Drawing Manual*.
- George Bridgman, *Constructive Anatomy*.
- Burne Hogarth, *Dynamic Anatomy* and *Dynamic Figure Drawing*.
- Leonardo da Vinci, anatomical and botanical notebooks (public-domain historical material).
- Eadweard Muybridge, *Animal Locomotion* (historical motion-study reference).
- Francis D.K. Ching, *Architectural Graphics*.
- Henry Dreyfuss, *The Measure of Man and Woman* (ergonomic reference; use with awareness of population variation).
