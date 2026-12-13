// Renders the FullCalendar Angular leaf the way an Angular CLI app consumes it.
// The Angular leaf carries no CSS imports, so the app adds the three
// FullCalendar sheets to angular.json `styles` (the documented setup).
// ../build-and-check.mjs builds it with the application and the webpack
// `browser` builders and asserts the result.
import { Component, provideExperimentalZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FullCalendar } from '@rozie-ui/fullcalendar-angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FullCalendar],
  template: '<rozie-full-calendar />',
})
class App {}

bootstrapApplication(App, { providers: [provideExperimentalZonelessChangeDetection()] }).catch((e) =>
  console.error(e),
);
