"""Run only the project's preview services in an owned Windows process job.

Preview credentials stay in DPAPI and anonymous stdin, never argv or logs.
Closing/crashing this launcher also closes all processes it started.
"""
import base64
import ctypes as c
import ctypes.wintypes as w
import json
import pathlib
import socket
import subprocess
import sys

root = pathlib.Path(__file__).resolve().parents[2]
runtime = root / 'output' / 'local-site-admin'
kernel = c.WinDLL('kernel32', use_last_error=True)
crypt = c.WinDLL('crypt32', use_last_error=True)


class Blob(c.Structure):
    _fields_ = [('size', w.DWORD), ('data', c.c_void_p)]


class BasicLimits(c.Structure):
    _fields_ = [('process_time', c.c_longlong), ('job_time', c.c_longlong),
                ('flags', w.DWORD), ('min_ws', c.c_size_t), ('max_ws', c.c_size_t),
                ('processes', w.DWORD), ('affinity', c.c_size_t),
                ('priority', w.DWORD), ('scheduling', w.DWORD)]


class JobLimits(c.Structure):
    _fields_ = [('basic', BasicLimits), ('io', c.c_ulonglong * 6),
                ('process_memory', c.c_size_t), ('job_memory', c.c_size_t),
                ('peak_process_memory', c.c_size_t), ('peak_job_memory', c.c_size_t)]


kernel.CreateJobObjectW.argtypes = [c.c_void_p, w.LPCWSTR]
kernel.CreateJobObjectW.restype = w.HANDLE
kernel.SetInformationJobObject.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD]
kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
kernel.GetCurrentProcess.restype = w.HANDLE
kernel.CreateMutexW.argtypes = [c.c_void_p, w.BOOL, w.LPCWSTR]
kernel.CreateMutexW.restype = w.HANDLE
kernel.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
kernel.ReleaseMutex.argtypes = [w.HANDLE]
kernel.CloseHandle.argtypes = [w.HANDLE]
kernel.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
kernel.OpenProcess.restype = w.HANDLE
kernel.GetProcessTimes.argtypes = [w.HANDLE] + [c.POINTER(w.FILETIME)] * 4
kernel.LocalFree.argtypes = [c.c_void_p]
kernel.LocalFree.restype = c.c_void_p
crypt.CryptUnprotectData.argtypes = [c.POINTER(Blob), c.c_void_p, c.c_void_p, c.c_void_p, c.c_void_p, w.DWORD, c.POINTER(Blob)]


def own_process_tree():
    job = kernel.CreateJobObjectW(None, None)
    limits = JobLimits()
    limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not job or not kernel.SetInformationJobObject(job, 9, c.byref(limits), c.sizeof(limits)):
        raise OSError('Cannot configure preview process job')
    if not kernel.AssignProcessToJobObject(job, kernel.GetCurrentProcess()):
        raise OSError('Cannot own preview process tree')
    return job  # Keep open until interpreter exit; the kernel then closes the tree.


def record_process(pid):
    times = [w.FILETIME() for _ in range(4)]
    handle = kernel.OpenProcess(0x1000, False, pid)
    try:
        if not handle or not kernel.GetProcessTimes(handle, *(c.byref(value) for value in times)):
            raise OSError('Cannot verify preview owner process')
        ticks = 504911232000000000 + (times[0].dwHighDateTime << 32) + times[0].dwLowDateTime
        (runtime / 'launcher.json').write_text(json.dumps({'id': pid, 'ticks': str(ticks)}), encoding='utf-8')
    finally:
        if handle:
            kernel.CloseHandle(handle)


def optional_wms_record():
    """Local only. An absent or unreadable optional key must not stop Pages."""
    try:
        raw = (runtime / 'knmi-wms.dpapi').read_bytes()
    except OSError:
        return b''
    if not 0 < len(raw) <= 4096:
        return b''
    storage = c.create_string_buffer(raw)
    encrypted, clear = Blob(len(raw), c.addressof(storage)), Blob()
    if not crypt.CryptUnprotectData(c.byref(encrypted), None, None, None, None, 1, c.byref(clear)):
        return b''
    try:
        record = c.string_at(clear.data, clear.size)
        return record if b'\n' not in record and b'\r' not in record else b''
    finally:
        c.memset(clear.data, 0, clear.size)
        kernel.LocalFree(clear.data)


def start_pages(node):
    mutex = kernel.CreateMutexW(None, False, r'Local\HundesalonNikaOwner8796')
    if not mutex:
        raise OSError('Cannot create preview launch mutex')
    locked = False
    try:
        locked = kernel.WaitForSingleObject(mutex, 90000) in (0, 128)
        if not locked:
            raise OSError('Another preview launch is in progress')
        try:
            with socket.create_connection(('127.0.0.1', 8796), 0.5):
                return None  # Preserve any existing listener, even an unrelated one.
        except OSError:
            pass
        storage = c.create_string_buffer((runtime / 'owner-key.dpapi').read_bytes())
        protected, key = Blob(len(storage.raw) - 1, c.addressof(storage)), Blob()
        if not crypt.CryptUnprotectData(c.byref(protected), None, None, None, None, 1, c.byref(key)):
            raise OSError('Cannot unprotect local preview credential')
        try:
            if key.size != 32:
                raise ValueError('Unexpected credential size')
            child = subprocess.Popen([node, str(root / 'tools/lib/local-site-admin.mjs')],
                                     cwd=root, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
            try:
                record_process(child.pid)
                with child.stdin as pipe:
                    pipe.write(base64.b64encode(c.string_at(key.data, key.size)) + b'\n')
                    pipe.write(optional_wms_record())
            except Exception:
                child.terminate()
                raise
            # Hold the same mutex as the interactive launcher until the port opens.
            for _ in range(120):
                if child.poll() is not None:
                    break
                try:
                    with socket.create_connection(('127.0.0.1', 8796), 0.5):
                        break
                except OSError:
                    import time
                    time.sleep(1)
            return child
        finally:
            if key.data:
                c.memset(key.data, 0, key.size)
                kernel.LocalFree(key.data)
    finally:
        if locked:
            kernel.ReleaseMutex(mutex)
        kernel.CloseHandle(mutex)


if __name__ == '__main__':
    try:
        if len(sys.argv) != 3 or sys.argv[1] not in ('pages', 'remote', 'supervisor'):
            raise ValueError('Expected preview role and Node executable')
        node = str(pathlib.Path(sys.argv[2]).resolve(strict=True))
        if pathlib.Path(node).name.lower() != 'node.exe':
            raise ValueError('Expected installed Node executable')
        job_handle = own_process_tree()
        if sys.argv[1] == 'pages':
            child = start_pages(node)
        else:
            script = 'tools/persistent-preview-supervisor.mjs' if sys.argv[1] == 'supervisor' else 'tools/lib/remote-preview-supervisor.mjs'
            arguments = [node, str(root / script)] + ([] if sys.argv[1] == 'supervisor' else ['--home'])
            child = subprocess.Popen(arguments,
                                     cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
        sys.exit(child.wait() if child else 23)
    except Exception as error:
        # Report only the exception type: never serialize decrypted credentials.
        (root / 'output/local-preview/launcher-error.txt').write_text(type(error).__name__, encoding='utf-8')
        sys.exit(1)
