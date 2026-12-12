---
"@rozie-ui/fullcalendar-angular": patch
---

Regenerated with the Angular CSS-import fix. The leaf now carries FullCalendar's skeleton, classic theme and classic palette CSS as component styles instead of importing them, so the calendar is styled under the Angular CLI application builder with no `angular.json` `styles` setup. Vite/analogjs consumers get the same CSS once, as before. The CSS is the one from the `fullcalendar` version the leaf was built against. No API change.
