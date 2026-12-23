# Test plan and results

| flow | automated cases |
| --- | --- |
| F01 music | happy path, empty, unsafe words, named artist |
| F02 song | happy path, refresh mid-way, AI down, quota, broken, silent, wrong address, stop, restart mid-job |
| F03 effect | keyboard only, loop, double click, unknown effect |
| F04 refine | trim, parts, longer, reuse |
| F05 library | search with symbols, filter, favourite, delete and cancel |
| F06 hand over | size limit, form text, both downloads |
| all | phone width, long title, accessibility scan, no console errors |

Every style and every effect is rendered and measured. The AI cases use a stand-in server that speaks the same protocol, not the real service.

Timing: in one run, 3 of 10 browser tests gave up while a sound was still being made, because other programs were using the PC. The waits are now longer and tests run one at a time. The checks did not change.
