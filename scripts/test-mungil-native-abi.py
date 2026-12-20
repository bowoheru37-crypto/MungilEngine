#!/usr/bin/env python3
"""Build and run the portable-core native ABI v1 smoke test."""
import pathlib
import shutil
import subprocess
import tempfile
root = pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="mungil-abi-") as build:
    cmake = shutil.which("cmake")
    if cmake:
        subprocess.run([cmake, "-S", str(root / "portable-core"), "-B", build,
                        "-DMUNGIL_BUILD_TESTS=ON", "-DMUNGIL_BUILD_SHARED_ABI=ON"], check=True)
        subprocess.run([cmake, "--build", build, "--parallel"], check=True)
        subprocess.run(["ctest", "--test-dir", build, "--output-on-failure"], check=True)
    else:
        compiler = shutil.which("cc") or shutil.which("gcc") or shutil.which("clang")
        if not compiler:
            raise SystemExit("native ABI test requires CMake or a C99 compiler")
        executable = pathlib.Path(build) / "mungil_abi_tests"
        subprocess.run([compiler, "-std=c99", "-Wall", "-Wextra", "-Wpedantic",
                        "-Wconversion", "-Wshadow", "-Werror",
                        "-I", str(root / "portable-core" / "include"),
                        str(root / "portable-core" / "src" / "mungil.c"),
                        str(root / "portable-core" / "src" / "abi.c"),
                        str(root / "portable-core" / "tests" / "test_abi.c"),
                        "-lm", "-o", str(executable)], check=True)
        subprocess.run([str(executable)], check=True)
