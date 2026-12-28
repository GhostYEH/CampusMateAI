#![no_std]

use core::panic::PanicInfo;

const MAX_NODES: usize = 16;

static mut EXPECTED: [u32; MAX_NODES] = [0; MAX_NODES];
static mut LEN: u32 = 0;
static mut STEP: u32 = 0;
static mut ERRORS: u32 = 0;
static mut STATUS: u32 = 0;

#[panic_handler]
fn panic(_info: &PanicInfo) -> ! {
    loop {}
}

#[no_mangle]
pub extern "C" fn expected_ptr() -> *mut u32 {
    unsafe { core::ptr::addr_of_mut!(EXPECTED) as *mut u32 }
}

#[no_mangle]
pub extern "C" fn reset(len: u32) -> u32 {
    if len == 0 || len as usize > MAX_NODES {
        return 0;
    }
    unsafe {
        LEN = len;
        STEP = 0;
        ERRORS = 0;
        STATUS = 0;
    }
    1
}

#[no_mangle]
pub extern "C" fn select(node: u32) -> i32 {
    unsafe {
        if STATUS == 2 || LEN == 0 || STEP >= LEN {
            return 2;
        }
        let expected = EXPECTED[STEP as usize];
        if node == expected {
            STEP += 1;
            STATUS = if STEP == LEN { 2 } else { 1 };
            return STATUS as i32;
        }
        ERRORS += 1;
        STATUS = 3;
        -1
    }
}

#[no_mangle]
pub extern "C" fn step() -> u32 {
    unsafe { STEP }
}

#[no_mangle]
pub extern "C" fn errors() -> u32 {
    unsafe { ERRORS }
}

#[no_mangle]
pub extern "C" fn status() -> u32 {
    unsafe { STATUS }
}

#[no_mangle]
pub extern "C" fn expected_len() -> u32 {
    unsafe { LEN }
}
