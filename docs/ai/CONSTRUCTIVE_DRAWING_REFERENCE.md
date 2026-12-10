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


## Expanded computer-drawing and visual-development workflow

The construction planner is the shared upstream description for procedural raster generation and prompt-assisted asset generation. Keep the stages ordered and expose the same plan to downstream renderers rather than maintaining separate drawing logic in each generator.

### Visual development sequence

1. **Reference decomposition:** identify the subject's function, species or typology, era, environment, camera, pose, scale and material. Extract landmarks and functional constraints; do not treat a text prompt as a substitute for missing geometry.
2. **Thumbnail and silhouette exploration:** generate several low-cost silhouette candidates first. Evaluate readability at the smallest intended on-screen size, negative-space clarity, recognizability and pose.
3. **Gesture and construction:** use line of action, major axes, primitive masses, cross-contours, joint chains, support polygons and perspective. Keep construction independent from surface decoration.
4. **Perspective and projection:** support orthographic studies for proportion, one-/two-/three-point perspective for illustration, and camera-aware projection for isometric / 2.5D assets. Keep vanishing directions and ground contact coherent.
5. **Value design:** establish a small number of value groups before color. Reserve the strongest contrast for the focal point, structural junctions and gameplay-readable edges. Check grayscale and thumbnail output.
6. **Color design:** use hue relationships, temperature contrast, saturation hierarchy and material-local palettes. Preserve prompt-locked colors and ensure palette ramps remain legible under mobile display conditions.
7. **Material definition:** identify the physical material before adding texture. Distinguish diffuse, metallic, rough, glossy, translucent, emissive and subsurface-like appearances through highlight width, contrast, edge behavior and texture scale.
8. **Lighting:** define key direction, fill, rim, ambient occlusion and cast-shadow logic. Avoid using emissive color as a substitute for illumination. Keep baked sprite lighting consistent with the selected camera and style.
9. **Surface detail:** use texture frequency appropriate to object scale. Align grain, fur, feather, scale, bark, masonry, cloth weave and panel seams with the underlying form and construction direction.
10. **Final polish and validation:** inspect silhouette, anatomy / structure, perspective, material readability, value grouping, palette count, clipping, alpha edges, atlas padding and performance budgets.

### Digital illustration and computer graphics techniques

- **Shape design:** use primary / secondary / tertiary shape hierarchy; vary circles, arcs, wedges and planar breaks intentionally. Keep a family resemblance across related assets without cloning silhouettes.
- **Line and edge control:** use contour, overlap, cross-contour, occlusion and selective interior lines. A focal edge may be crisp while turning or distant edges soften or disappear.
- **Form shading:** use plane-based value changes for low-poly and cel styles; smooth normal-based gradients for rounded materials; clustered pixel ramps for pixel art. The pixel rasterizer also estimates a bounded 2D form normal from the alpha silhouette to apply deterministic directional edge lighting and concavity darkening without random texture noise.
- **Texture synthesis:** combine low-frequency structure with restrained mid/high-frequency detail. Use domain-warped noise, cellular patterns, ridged noise, directional grain and deterministic masks only where they explain a material or natural process.
- **Procedural geometry:** use primitive decomposition, sweep / extrusion, bevels, lathe profiles, subdivision-aware topology, shape grammars and parameterized modules. Validate manifoldness, normals, UVs and collision proxies in the relevant 3D pipeline.
- **Natural growth:** use L-systems / branching grammars, phyllotaxis, tropism, competition, age and environmental constraints. Randomness must be seeded and subordinate to plausible attachment and growth rules.
- **Architectural generation:** combine footprint / massing, modular bays, split grammars, facade grammars, structural load paths, openings and context-sensitive weathering.
- **Digital paint behavior:** emulate brush families through mark direction, stroke length, edge softness, opacity buildup and pigment variation; do not simply overlay random noise and call it painterly.
- **Composition:** use focal hierarchy, rule-of-thirds or deliberate alternatives, leading lines, depth layers, framing, controlled asymmetry and negative-space planning.

### Mungil visual identity: "Crafted Luminous Realism"

Mungil's shared visual identity should sit above the individual art-style selector, not replace it. Pixel, anime, watercolor, low-poly, vector, isometric and realistic styles remain distinct render modes while sharing a consistent design philosophy:

- **Believable construction:** every form has a plausible volume, attachment, support, joint or growth origin.
- **Handcrafted silhouette:** use controlled asymmetry and memorable primary shapes rather than generic symmetric templates.
- **Material honesty:** material response is recognizable before micro-detail is added.
- **Luminous focal accents:** reserve emissive or saturated accents for readable story / gameplay signals, not every surface.
- **Layered value planes:** preserve clear shadow, midtone and light separation at small display sizes.
- **Selective edges:** emphasize structural and focal edges; soften turning and secondary edges.
- **Narrative micro-details:** details should communicate use, age, culture, environment or function.
- **Procedural restraint:** avoid uniform noise, random ornament, identical repetition and over-detailed silhouettes.

This identity is a design grammar, not a fixed palette or mandatory glow effect. A desert stone ruin, a soft watercolor flower and a pixel-art hero should remain visually distinct.

### Asset-family-specific constraints

| Family | Construction priorities | Surface and visual priorities |
|---|---|---|
| Humanoid | gesture, skull / jaw, ribcage, pelvis, joint chain, hands, feet, clothing layers | anatomy flow, fabric tension, hair direction, armor seams, readable face |
| Animal | species landmarks, spine, shoulder / pelvis, gait, paw / hoof / beak | fur / feather / scale flow, species markings, age and environment |
| Creature | locomotion, center of gravity, support polygon, appendage roots | signature silhouette, controlled exaggeration, differentiated organic / hard materials |
| Plant | growth axis, branching, nodes, phyllotaxis, leaf planes | vein direction, age, damage, light exposure, varied clusters |
| Building | footprint, structural bays, openings, load-bearing sequence, roof | material modules, weathering by exposure, facade rhythm, readable scale |
| Furniture | ergonomics, contact surfaces, load path, joinery | grain direction, upholstery seams, bevels, wear at touch points |
| Vehicle | chassis, wheelbase, axles, suspension, cabin and ground plane | panel gaps, glazing, tire material, paint, dirt and wear by airflow / contact |
| Object | major axis, function, attachment and interface geometry | material-specific highlights, wear zones, labels and focal ornament |

### Determinism, performance and quality gates

- Keep seeds, variation salts, style IDs and generation parameters explicit and serializable.
- Same prompt, seed, style and options must reproduce the same output; do not use ambient randomness in render paths.
- Clamp prompt size, canvas dimensions, geometry complexity, recursion depth, primitive counts and texture resolution.
- Separate preview, mobile-runtime and offline/high-quality profiles. Increase quality through bounded budgets, not unbounded detail.
- Preserve explicit user constraints: subject identity, required accessories, colors, camera, silhouette features and exclusions take precedence over procedural variation.
- Keep raster, vector and 3D quality checks distinct. A successful sprite validation is not proof of 3D topology, rigging, PBR correctness or photorealism.
- Validate alpha bounds, empty outputs, palette diversity, silhouette connectivity, clipping, atlas padding, normal orientation, UV seams, mesh degeneracy and material completeness where applicable.
- For Android 5.0 / API 21 and low-end devices, prefer bounded CPU rasterization, compact typed arrays, pooled buffers, cached deterministic plans, incremental generation and cancellable work. Keep expensive high-quality rendering optional and off the critical frame path.
- Add golden-image / perceptual regression fixtures only with licensed, versioned source assets. Record generator version, seed, style and parameters for reproducibility.

### Research references for implementation

- Freiknecht & Effelsberg, *A Survey on the Procedural Generation of Virtual Worlds* (2017): terrain, vegetation, buildings, living beings and performance trade-offs. https://doi.org/10.3390/mti1040027
- Smelik et al., *A Survey on Procedural Modelling for Virtual Worlds* (2014): procedural modeling, intuitive control and interactive artist workflows. https://doi.org/10.1111/cgf.12276
- Togelius et al., *Procedural Content Generation for Games: A Survey* (2011): game content categories, generative grammars and procedural techniques.
- Fukaya, Daylamani-Zad & Agius, *Intelligent Generation of Graphical Game Assets: A Conceptual Framework and Systematic Review of the State of the Art* (ACM Computing Surveys, 2025): synthesis of graphical asset generation research. https://doi.org/10.1145/3708499
- Pearson BTEC, *Drawing Concept Art for Computer Games*: anatomy, environment, object drawing, perspective, materials and visual communication.
- Loomis, Vilppu, Bridgman and Hogarth: proportion, gesture, interlocking masses and dynamic anatomy.
- Francis D.K. Ching, *Architectural Graphics*: architectural perspective, orthographic representation and spatial communication.
- The GDC / SIGGRAPH procedural modeling literature: artist-controllable grammars, material-aware procedural graphs and production constraints.

Reference material is used to derive general techniques and implementation rules. Mungil should develop original visual combinations and avoid copying protected characters, artworks, or a living artist's signature style.


## Related 3D production standard

The curated 3D sculpting, CAD, procedural geometry, PBR, glTF delivery, license and photorealism implementation standard now lives in [PROCEDURAL_3D_PHOTOREALISM_REFERENCE.md](./PROCEDURAL_3D_PHOTOREALISM_REFERENCE.md). Use that document for the full 3D pipeline; this document remains the drawing and visual-development foundation.
