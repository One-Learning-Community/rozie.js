---
"@rozie-ui/fullcalendar-react": patch
"@rozie-ui/fullcalendar-vue": patch
"@rozie-ui/fullcalendar-svelte": patch
"@rozie-ui/fullcalendar-angular": patch
"@rozie-ui/fullcalendar-solid": patch
"@rozie-ui/fullcalendar-lit": patch
---

Slot content rendered into calendar cells is now unmounted when FullCalendar removes the cell, and when the calendar is destroyed. Previously it was never unmounted, so components inside those slots kept running and held on to their resources after the cell was gone. If one slot fill throws while it is being torn down, the others are still torn down.

Known limitation on Angular: a slot fill that throws while being destroyed can still disrupt teardown, because Angular destroys those views before the wrapper's cleanup runs. This is the same as any native Angular child that throws on destroy.
