// Renders the FullCalendar Angular leaf the way an Angular CLI app consumes it.
// The leaf keeps FullCalendar's CSS as bare imports (so it always matches the
// installed `fullcalendar`); the Angular CLI application builder does not link
// CSS imported from TypeScript, so the app adds the three sheets to angular.json
// `styles` (the documented setup). ../build-and-check.mjs asserts the result.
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
