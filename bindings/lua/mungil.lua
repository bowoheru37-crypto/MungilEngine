-- Mungil LuaJIT adapter for the existing Native C ABI v1.
-- This module deliberately does not implement a second engine/runtime.
local ffi = require("ffi")

ffi.cdef[[
  typedef struct MungilAbiWorld MungilAbiWorld;
  typedef uint32_t MungilAbiEntityHandle;
  typedef struct MungilAbiEntity { int32_t x; int32_t y; int32_t vx; int32_t vy; } MungilAbiEntity;
  uint32_t mungil_abi_version(void);
  uint32_t mungil_abi_max_entities(void);
  uint32_t mungil_abi_max_serialized_bytes(void);
  int mungil_abi_world_create(MungilAbiWorld **out_world);
  void mungil_abi_world_destroy(MungilAbiWorld **world);
  int mungil_abi_entity_spawn(MungilAbiWorld *world, int32_t x, int32_t y, MungilAbiEntityHandle *out_handle);
  int mungil_abi_entity_destroy(MungilAbiWorld *world, MungilAbiEntityHandle handle);
  int mungil_abi_entity_set_velocity(MungilAbiWorld *world, MungilAbiEntityHandle handle, int32_t vx, int32_t vy);
  int mungil_abi_entity_read(const MungilAbiWorld *world, MungilAbiEntityHandle handle, MungilAbiEntity *out_entity);
  int mungil_abi_world_step(MungilAbiWorld *world);
  int mungil_abi_world_get_tick(const MungilAbiWorld *world, uint32_t *out_tick);
  int mungil_abi_world_get_active_count(const MungilAbiWorld *world, uint32_t *out_count);
  int mungil_abi_world_serialized_size(size_t *out_size);
  int mungil_abi_world_serialize(const MungilAbiWorld *world, uint8_t *buffer, size_t capacity, size_t *out_written);
  int mungil_abi_world_deserialize(MungilAbiWorld *world, const uint8_t *buffer, size_t length);
]]

local explicit = os.getenv("MUNGIL_CORE_LIBRARY")
local C = ffi.load(explicit or "mungil_abi")
local ABI_VERSION = 1
local MAX_SERIALIZED_BYTES = 65536
if tonumber(C.mungil_abi_version()) ~= ABI_VERSION then
  error("unsupported Mungil native ABI version; expected v1", 2)
end

local function status(operation, code)
  if tonumber(code) ~= 0 then
    error(string.format("%s failed: native ABI status %d", operation, tonumber(code)), 3)
  end
end

local function integer(value, name, minimum, maximum)
  if type(value) ~= "number" or value ~= math.floor(value) then
    error(name .. " must be an integer", 3)
  end
  if value < minimum or value > maximum then
    error(name .. " is outside its supported integer range", 3)
  end
  return value
end

local World = {}
World.__index = World

function World.new()
  local handle = ffi.new("MungilAbiWorld*[1]")
  status("world create", C.mungil_abi_world_create(handle))
  if handle[0] == nil then error("world create returned a null handle", 2) end
  local pointer = ffi.gc(handle[0], function(value)
    local owned = ffi.new("MungilAbiWorld*[1]", value)
    C.mungil_abi_world_destroy(owned)
  end)
  return setmetatable({ _handle = pointer }, World)
end

function World:_require_open()
  if self._handle == nil then
    error("Mungil World is closed", 3)
  end
  return self._handle
end

function World:close()
  if self._handle ~= nil then
    local pointer = self._handle
    self._handle = nil
    ffi.gc(pointer, nil)
    local owned = ffi.new("MungilAbiWorld*[1]", pointer)
    C.mungil_abi_world_destroy(owned)
  end
end

function World:spawn(x, y)
  if x == nil then x = 0 end
  if y == nil then y = 0 end
  x, y = integer(x, "x", -2147483648, 2147483647), integer(y, "y", -2147483648, 2147483647)
  local out = ffi.new("MungilAbiEntityHandle[1]")
  status("entity spawn", C.mungil_abi_entity_spawn(self:_require_open(), x, y, out))
  return tonumber(out[0])
end

function World:destroy_entity(handle)
  handle = integer(handle, "entity handle", 1, 4294967295)
  status("entity destroy", C.mungil_abi_entity_destroy(self:_require_open(), handle))
end

function World:set_velocity(handle, vx, vy)
  handle = integer(handle, "entity handle", 1, 4294967295)
  vx, vy = integer(vx, "vx", -2147483648, 2147483647), integer(vy, "vy", -2147483648, 2147483647)
  status("entity set velocity", C.mungil_abi_entity_set_velocity(self:_require_open(), handle, vx, vy))
end

function World:read(handle)
  handle = integer(handle, "entity handle", 1, 4294967295)
  local entity = ffi.new("MungilAbiEntity[1]")
  status("entity read", C.mungil_abi_entity_read(self:_require_open(), handle, entity))
  return { x = tonumber(entity[0].x), y = tonumber(entity[0].y), vx = tonumber(entity[0].vx), vy = tonumber(entity[0].vy) }
end

function World:step()
  status("world step", C.mungil_abi_world_step(self:_require_open()))
end

function World:tick()
  local out = ffi.new("uint32_t[1]")
  status("world get tick", C.mungil_abi_world_get_tick(self:_require_open(), out))
  return tonumber(out[0])
end

function World:active_count()
  local out = ffi.new("uint32_t[1]")
  status("world get active count", C.mungil_abi_world_get_active_count(self:_require_open(), out))
  return tonumber(out[0])
end

function World:serialize()
  local capacity = ffi.new("size_t[1]")
  status("world serialized size", C.mungil_abi_world_serialized_size(capacity))
  local size = tonumber(capacity[0])
  if size <= 0 or size > MAX_SERIALIZED_BYTES then error("native ABI returned an invalid serialization bound", 2) end
  local buffer, written = ffi.new("uint8_t[?]", size), ffi.new("size_t[1]")
  status("world serialize", C.mungil_abi_world_serialize(self:_require_open(), buffer, size, written))
  local length = tonumber(written[0])
  if length > size then error("native ABI returned an invalid serialized length", 2) end
  return ffi.string(buffer, length)
end

function World:deserialize(data)
  if type(data) ~= "string" then error("deserialize expects a byte string", 2) end
  if #data == 0 or #data > MAX_SERIALIZED_BYTES then error("serialized data length is outside ABI v1 bounds", 2) end
  local buffer = ffi.new("uint8_t[?]", #data)
  ffi.copy(buffer, data, #data)
  status("world deserialize", C.mungil_abi_world_deserialize(self:_require_open(), buffer, #data))
end

return { World = World, ABI_VERSION = ABI_VERSION, MAX_ENTITIES = tonumber(C.mungil_abi_max_entities()) }
