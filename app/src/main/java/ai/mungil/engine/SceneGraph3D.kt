package ai.mungil.engine

/**
 * Fixed-capacity 3D scene graph.
 *
 * Structural edits may scan the bounded node table. Transform propagation uses
 * preallocated arrays and caller-owned math objects; it performs no collection
 * creation or recursion. Call updateWorldTransforms() after edits and before
 * rendering. Do not mutate this graph concurrently from multiple threads.
 */
class SceneGraph3D(val capacity: Int = 512) {
    private val ids: Array<String?> 
    private val names: Array<String?>
    private val parents: IntArray
    private val firstChildren: IntArray
    private val nextSiblings: IntArray
    private val localTransforms: Array<Transform3D>
    private val localMatrices: Array<Mat4f>
    private val worldMatrices: Array<Mat4f>
    private val traversalStack: IntArray
    /** Absolute high-precision positions for root nodes; descendants remain parent-local. */
    private val canonicalRootPositions: Array<WorldPosition?>
    private var count = 0

    private companion object {
        val NODE_ID_REGEX = Regex("[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}")
    }

    init {
        require(capacity in 1..4096) { "Scene graph capacity must be between 1 and 4096." }
        ids = arrayOfNulls(capacity)
        names = arrayOfNulls(capacity)
        parents = IntArray(capacity) { -1 }
        firstChildren = IntArray(capacity) { -1 }
        nextSiblings = IntArray(capacity) { -1 }
        localTransforms = Array(capacity) { Transform3D() }
        localMatrices = Array(capacity) { Mat4f() }
        worldMatrices = Array(capacity) { Mat4f() }
        traversalStack = IntArray(capacity)
        canonicalRootPositions = arrayOfNulls(capacity)
    }

    val nodeCount: Int get() = count

    fun addNode(id: String, name: String, parentId: String? = null, local: Transform3D = Transform3D()): Boolean {
        if (!isValidId(id) || name.isBlank() || name.length > 96 || findIndex(id) >= 0) return false
        if (!isValidTransform(local)) return false
        val parentIndex = if (parentId == null) -1 else findIndex(parentId)
        if (parentId != null && parentIndex < 0) return false
        val slot = findFreeSlot()
        if (slot < 0) return false

        ids[slot] = id
        names[slot] = name
        parents[slot] = parentIndex
        firstChildren[slot] = -1
        nextSiblings[slot] = -1
        copyTransform(local, localTransforms[slot])
        localTransforms[slot].rotation.normalize()
        if (!localTransforms[slot].writeMatrix(localMatrices[slot])) {
            clearSlot(slot)
            return false
        }
        worldMatrices[slot].identity()
        if (parentIndex >= 0) attachChild(parentIndex, slot)
        count++
        return true
    }

    /**
     * Reparents a node while retaining its local transform.
     * Returns false for unknown IDs, self-parenting, or ancestry cycles.
     */
    fun setParent(childId: String, parentId: String?): Boolean {
        val child = findIndex(childId)
        if (child < 0) return false
        // An absolute world-space root cannot silently become a parent-local child.
        if (parentId != null && canonicalRootPositions[child] != null) return false
        val newParent = if (parentId == null) -1 else findIndex(parentId)
        if (parentId != null && newParent < 0) return false
        if (newParent == child) return false
        var ancestor = newParent
        while (ancestor >= 0) {
            if (ancestor == child) return false
            ancestor = parents[ancestor]
        }
        if (parents[child] == newParent) return true
        detachChild(parents[child], child)
        parents[child] = newParent
        nextSiblings[child] = -1
        if (newParent >= 0) attachChild(newParent, child)
        return true
    }

    /** Copies caller-owned local values; graph never retains the input object. */
    fun setLocalTransform(id: String, transform: Transform3D): Boolean {
        val index = findIndex(id)
        if (index < 0 || !isValidTransform(transform)) return false
        copyTransform(transform, localTransforms[index])
        localTransforms[index].rotation.normalize()
        return localTransforms[index].writeMatrix(localMatrices[index])
    }

    /** Assigns a canonical double-precision absolute position to a root node. */
    fun setRootWorldPosition(id: String, position: WorldPosition): Boolean {
        val index = findIndex(id)
        if (index < 0 || parents[index] >= 0 || !position.isValid()) return false
        canonicalRootPositions[index] = position.copy()
        return true
    }

    /** Returns a copy of the canonical root position, or null for local-only nodes. */
    fun rootWorldPosition(id: String): WorldPosition? {
        val index = findIndex(id)
        return if (index >= 0) canonicalRootPositions[index]?.copy() else null
    }

    /** Removes absolute positioning and restores the node's regular local translation. */
    fun clearRootWorldPosition(id: String): Boolean {
        val index = findIndex(id)
        if (index < 0 || parents[index] >= 0) return false
        canonicalRootPositions[index] = null
        return true
    }

    /**
     * Propagates parent-before-child world matrices. Absolute root positions are
     * converted to origin-relative floats only at this renderer-facing boundary.
     * All storage is preallocated; no recursive calls or per-update collections.
     */
    fun updateWorldTransforms(originRebaser: WorldOriginRebaser? = null): Boolean {
        var top = 0
        for (index in 0 until capacity) {
            if (ids[index] != null && parents[index] < 0) {
                traversalStack[top++] = index
            }
        }
        var visited = 0
        while (top > 0) {
            val index = traversalStack[--top]
            val parent = parents[index]
            if (parent < 0) {
                val absolute = canonicalRootPositions[index]
                if (absolute == null) {
                    copyMatrix(localMatrices[index], worldMatrices[index])
                } else {
                    val rebaser = originRebaser ?: return false
                    val local = absolute.relativeFloatTo(
                        rebaser.origin,
                        rebaser.thresholdMeters * 4.0
                    ) ?: return false
                    if (!local.isFinite() || !localTransforms[index].writeMatrix(localMatrices[index])) return false
                    localMatrices[index].values[12] = local.x
                    localMatrices[index].values[13] = local.y
                    localMatrices[index].values[14] = local.z
                    copyMatrix(localMatrices[index], worldMatrices[index])
                }
            } else {
                Mat4f.multiply(worldMatrices[index], worldMatrices[parent], localMatrices[index])
            }
            visited++
            var child = firstChildren[index]
            while (child >= 0) {
                if (top >= capacity) return false
                traversalStack[top++] = child
                child = nextSiblings[child]
            }
        }
        return visited == count
    }

    /** Copies a world matrix into a caller-owned output matrix. */
    fun copyWorldMatrix(id: String, out: Mat4f): Boolean {
        val index = findIndex(id)
        if (index < 0) return false
        copyMatrix(worldMatrices[index], out)
        return true
    }

    fun copyWorldPosition(id: String, out: Vec3f): Boolean {
        val index = findIndex(id)
        if (index < 0) return false
        val values = worldMatrices[index].values
        return out.set(values[12], values[13], values[14]).isFinite()
    }

    fun parentIdOf(id: String): String? {
        val index = findIndex(id)
        if (index < 0) return null
        val parent = parents[index]
        return if (parent >= 0) ids[parent] else null
    }

    fun childCountOf(id: String): Int {
        val index = findIndex(id)
        if (index < 0) return 0
        var total = 0
        var child = firstChildren[index]
        while (child >= 0) {
            total++
            child = nextSiblings[child]
        }
        return total
    }

    /** Removes a node and all descendants using the fixed traversal stack. */
    fun removeSubtree(id: String): Boolean {
        val root = findIndex(id)
        if (root < 0) return false
        detachChild(parents[root], root)
        var top = 0
        traversalStack[top++] = root
        var removed = 0
        while (top > 0) {
            val index = traversalStack[--top]
            var child = firstChildren[index]
            while (child >= 0) {
                val next = nextSiblings[child]
                if (top >= capacity) return false
                traversalStack[top++] = child
                child = next
            }
            clearSlot(index)
            removed++
        }
        count -= removed
        return true
    }

    fun contains(id: String): Boolean = findIndex(id) >= 0

    private fun isValidId(id: String): Boolean =
        id.length in 1..64 && NODE_ID_REGEX.matches(id)

    private fun isValidTransform(transform: Transform3D): Boolean {
        val p = transform.position
        val r = transform.rotation
        val s = transform.scale
        if (!p.isFinite() || !r.isFinite() || !s.isFinite()) return false
        if (kotlin.math.abs(p.x) > 1_000_000f ||
            kotlin.math.abs(p.y) > 1_000_000f ||
            kotlin.math.abs(p.z) > 1_000_000f) return false
        if (kotlin.math.abs(s.x) > 1_000f ||
            kotlin.math.abs(s.y) > 1_000f ||
            kotlin.math.abs(s.z) > 1_000f) return false
        val norm = r.x * r.x + r.y * r.y + r.z * r.z + r.w * r.w
        return norm.isFinite() && norm > 1e-16f
    }

    private fun copyTransform(source: Transform3D, target: Transform3D) {
        target.position.set(source.position)
        target.rotation.x = source.rotation.x
        target.rotation.y = source.rotation.y
        target.rotation.z = source.rotation.z
        target.rotation.w = source.rotation.w
        target.scale.set(source.scale)
    }

    private fun copyMatrix(source: Mat4f, target: Mat4f) {
        source.values.copyInto(target.values)
    }

    private fun findIndex(id: String): Int {
        for (index in 0 until capacity) {
            if (ids[index] == id) return index
        }
        return -1
    }

    private fun findFreeSlot(): Int {
        for (index in 0 until capacity) if (ids[index] == null) return index
        return -1
    }

    private fun attachChild(parent: Int, child: Int) {
        nextSiblings[child] = firstChildren[parent]
        firstChildren[parent] = child
    }

    private fun detachChild(parent: Int, child: Int) {
        if (parent < 0) return
        var previous = -1
        var current = firstChildren[parent]
        while (current >= 0) {
            if (current == child) {
                if (previous < 0) firstChildren[parent] = nextSiblings[current]
                else nextSiblings[previous] = nextSiblings[current]
                nextSiblings[current] = -1
                return
            }
            previous = current
            current = nextSiblings[current]
        }
    }

    private fun clearSlot(index: Int) {
        ids[index] = null
        names[index] = null
        canonicalRootPositions[index] = null
        parents[index] = -1
        firstChildren[index] = -1
        nextSiblings[index] = -1
        localTransforms[index].position.set(0f, 0f, 0f)
        localTransforms[index].rotation.identity()
        localTransforms[index].scale.set(1f, 1f, 1f)
        localMatrices[index].identity()
        worldMatrices[index].identity()
    }
}
