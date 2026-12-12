// Renders the published-shape FullCalendar Angular leaf with NO stylesheet setup
// of its own (nothing in angular.json `styles`, no CSS import here). The leaf must
// carry FullCalendar's CSS itself for the calendar to be styled under the Angular
// CLI application builder; ../check-cli-build.mjs asserts that it does.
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
