import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { apiTimeoutInterceptor } from './core/interceptors/api-timeout.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // Page transitions are driven by GSAP in MotionService.
    provideRouter(routes),
    provideHttpClient(withInterceptors([apiTimeoutInterceptor,authInterceptor]))
  ]
};
