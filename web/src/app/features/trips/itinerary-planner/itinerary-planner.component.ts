import { PlaceLocationPickerComponent } from './place-location-picker.component';
import { Subscription } from 'rxjs';
import { DayRouteMapComponent } from './day-route-map.component';
import { currentPosition } from '../../../core/utils/device-access';
import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  OnDestroy,
  Output,
  SimpleChanges,
  ElementRef,
  ViewChild,
  inject
} from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import * as L from 'leaflet';

import { Trip } from '../../../core/models/trip.model';
import {
  CreateItineraryItemRequest,
  ItineraryDay,
  ItineraryItem,
  TripItinerary,
  UpdateItineraryItemRequest
} from '../../../core/models/itinerary.model';
import { Place } from '../../../core/models/place.model';
import { RoadEstimate, ItineraryService } from '../../../core/services/itinerary.service';
import { PlaceService } from '../../../core/services/place.service';

interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

interface RouteStop extends RouteCoordinate {
  id: string;
  name: string;
  imageUrl?: string;
  item?: ItineraryItem;
  isStay?: boolean;
}

interface RouteLeg {
  from: RouteStop;
  to: RouteStop;
  distanceKm: number;
}

interface DayRoutePlan {
  day: ItineraryDay;
  stops: RouteStop[];
  visitStops: RouteStop[];
  legs: RouteLeg[];
  totalDistanceKm: number;
  googleMapsUrl: string;
  unmappedItems: ItineraryItem[];
}

@Component({
  selector: 'app-itinerary-planner',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, DayRouteMapComponent, PlaceLocationPickerComponent],
  styleUrls: ['./itinerary-premium.scss'],
  template: `
    <section class="planner">
      <div class="planner-toolbar">
        <div>
          <span class="eyebrow">ITINERARY PLANNER</span>
          <h2>Plan the trip day by day</h2>
          <p>Add activities, timing, places, estimated cost and notes.</p>
        </div>

        <button
          *ngIf="canEdit"
          type="button"
          class="btn primary"
          (click)="openCreateDay()"
        >
          <span class="material-symbols-outlined">add</span>
          Add Day
        </button>
      </div>

      <label *ngIf="itinerary?.days?.length" class="day-focus">View day<select [(ngModel)]="selectedPlanningDayId" (ngModelChange)="mobileDayId=$event"><option [ngValue]="0">All days</option><option *ngFor="let day of itinerary?.days" [ngValue]="day.id">Day {{day.dayNumber}} · {{day.title || 'Sightseeing'}}</option></select></label>
      <div *ngIf="isLoading" class="state-card">
        <div class="spinner"></div>
        <span>Loading itinerary...</span>
      </div>

      <div *ngIf="!isLoading && loadError" class="state-card error">
        <span class="material-symbols-outlined">error</span>
        <div>
          <strong>Unable to load itinerary</strong>
          <p>{{ loadError }}</p>
        </div>
        <button type="button" class="btn secondary" (click)="loadAll()">Retry</button>
      </div>

      <ng-container *ngIf="!isLoading && !loadError">
        <div class="summary-grid">
          <article>
            <span>Days</span>
            <strong>{{ itinerary?.totalDays || 0 }}</strong>
          </article>
          <article>
            <span>Activities</span>
            <strong>{{ itinerary?.totalActivities || 0 }}</strong>
          </article>
          <article>
            <span>Estimated Cost</span>
            <strong>{{ formatCurrency(itinerary?.totalEstimatedCost || 0) }}</strong>
          </article>
        </div>

        <button *ngIf="itinerary?.totalActivities" type="button" class="mobile-route-toggle" (click)="mobileRouteOpen=!mobileRouteOpen" [attr.aria-expanded]="mobileRouteOpen" aria-controls="trip-route-tools"><span class="route-toggle-label"><span class="material-symbols-outlined" aria-hidden="true">map</span>Smart route map</span><span class="route-toggle-action">{{ mobileRouteOpen ? 'Collapse' : 'Expand' }}<span class="material-symbols-outlined" aria-hidden="true">{{ mobileRouteOpen ? 'expand_less' : 'expand_more' }}</span></span></button>
        <section *ngIf="itinerary?.totalActivities" id="trip-route-tools" class="route-planner-card" [class.mobile-route-open]="mobileRouteOpen">
          <div class="route-planner-heading">
            <div>
              <span class="eyebrow">SMART ROUTE MAP</span>
              <h3>Your daily sightseeing route</h3>
              <p>Stay → nearby sights → return to stay.</p>
            </div>
            <button
              *ngIf="canEdit"
              type="button"
              class="btn optimize-btn"
              [disabled]="isOptimizing || !routeStart"
              (click)="optimizeAllDayRoutes()"
            >
              <span class="material-symbols-outlined">route</span>
              {{ isOptimizing ? 'Optimizing...' : 'Save sightseeing order' }}
            </button>
          </div>

          <div class="route-controls">
            <label class="route-start-field">
              <span>Starting / staying location</span>
              <select [ngModel]="routeStartPlaceId" (change)="selectRouteStart($event)" [ngModelOptions]="{standalone:true}">
                <option value="">Select saved stay or place</option>
                <option *ngFor="let place of mappedPlaces" [value]="place.id">
                  {{ place.name }} · {{ formatCategory(place.category) }}
                </option>
                <option *ngIf="currentLocation" value="CURRENT_LOCATION">My current location</option>
                <option *ngIf="mapSelectedLocation" value="MAP_LOCATION">Selected map location</option>
              </select>
            </label>
            <button type="button" class="location-btn" (click)="useCurrentLocation()" [disabled]="isLocating">
              <span class="material-symbols-outlined">my_location</span>
              {{ isLocating ? 'Finding location...' : 'Use my current location' }}
            </button>
            <button type="button" class="location-btn map-select-btn" (click)="openMapPicker()">
              <span class="material-symbols-outlined">map</span>
              Select in map
            </button>
          </div>

          <div *ngIf="routeMessage" class="route-message" [class.error]="routeMessageIsError">
            {{ routeMessage }}
          </div>

          <div *ngIf="!routeStart" class="route-start-prompt">
            <span class="material-symbols-outlined">hotel</span>
            Select your hotel, homestay, or current location to prepare the nearest-first route.
          </div>

          <div *ngIf="routeStart" class="day-routes">
            <article *ngFor="let plan of dayRoutePlans; trackBy: trackRoutePlan" class="day-route-card" [class.day-even]="plan.day.dayNumber % 2 === 0" [class.route-day-collapsed]="collapsedRouteDays.has(plan.day.id)">
              <header>
                <div>
                  <span>DAY {{ plan.day.dayNumber }}</span>
                  <h4>{{ plan.day.title || ('Day ' + plan.day.dayNumber + ' route') }}</h4>
                </div>
                <div class="route-totals">
                  <strong>{{ plan.totalDistanceKm | number:'1.0-1' }} km</strong>
                  <span>Direct distance</span>
                </div>
                <button type="button" class="route-day-toggle" (click)="toggleRouteDay(plan.day.id)" [attr.aria-expanded]="!collapsedRouteDays.has(plan.day.id)" [attr.aria-label]="(collapsedRouteDays.has(plan.day.id) ? 'Expand' : 'Collapse') + ' Day ' + plan.day.dayNumber + ' route'"><span class="material-symbols-outlined" aria-hidden="true">{{ collapsedRouteDays.has(plan.day.id) ? 'expand_more' : 'expand_less' }}</span></button>
              </header>

              <ng-container *ngIf="plan.visitStops.length">
                <app-day-route-map [stops]="plan.stops" [dayNumber]="plan.day.dayNumber" [roadPath]="roadEstimate(plan)?.path || []" />
                <ol class="route-stop-list" [attr.aria-label]="'Day ' + plan.day.dayNumber + ' stops in order'">
                  <li><span class="route-stop-badge stay">H</span>{{ plan.stops[0].name }}</li>
                  <li *ngFor="let stop of plan.visitStops; let i = index"><span class="route-stop-badge">{{ i + 1 }}</span>{{ stop.name }}</li>
                </ol>
                <p class="route-distance-note">Nearest-next order · straight-line distances</p>
                <button type="button" class="btn secondary" [disabled]="loadingRoad[plan.day.id] || plan.stops.length>25" (click)="estimateDayDrive(plan)">{{loadingRoad[plan.day.id] ? 'Estimating drive…' : 'Get driving estimate'}}</button>
                <p *ngIf="plan.stops.length>25" class="route-distance-note">Use Maps for routes with more than 25 stops.</p>
                <div *ngIf="roadEstimate(plan) as road" class="road-summary" role="status">
                  <strong *ngIf="road.available">{{road.distanceKm | number:'1.0-1'}} km by road · {{road.durationMinutes | number:'1.0-0'}} min driving</strong>
                  <p>{{road.message}}</p>
                  <ol *ngIf="road.available"><li *ngFor="let leg of road.legs;let i=index">{{plan.stops[i].name}} → {{plan.stops[i+1].name}}: {{leg.distanceKm | number:'1.0-1'}} km · {{leg.durationMinutes | number:'1.0-0'}} min</li></ol>
                </div>
              </ng-container>
              <div *ngIf="plan.unmappedItems.length" class="unmapped-stops"><strong>Location needed</strong><span *ngFor="let item of plan.unmappedItems" class="unmapped-row">{{ item.title }} <button *ngIf="canEdit && placeOf(item)" type="button" class="set-on-map" (click)="startPick(item)">Set on map</button></span></div>
              <p *ngIf="pickError" class="route-distance-note" role="alert">{{ pickError }}</p>
              <app-place-location-picker *ngIf="pickingItem" [placeName]="pickingItem.title" [centre]="pickCentre()" (located)="onPicked($event)" (cancelled)="pickingItem=null"></app-place-location-picker>

              <div *ngIf="plan.stops.length <= 1" class="day-route-empty">
                Add mapped places to Day {{ plan.day.dayNumber }} to generate its route.
              </div>

              <button *ngIf="plan.visitStops.length<=3 && plan.legs.length && plan.googleMapsUrl" type="button" class="google-route-link" (click)="navigateToGoogleMaps(plan.googleMapsUrl, $event)">
                <span class="material-symbols-outlined">map</span>
                Open complete Day {{ plan.day.dayNumber }} route in Google Maps
                <span class="material-symbols-outlined">open_in_new</span>
              </button>
            </article>
          </div>
        </section>

        <div *ngIf="!itinerary?.days?.length" class="empty-card">
          <span class="material-symbols-outlined">route</span>
          <h3>No itinerary days yet</h3>
          <p>Create Day 1 and start adding activities for this trip.</p>
          <button *ngIf="canEdit" type="button" class="btn primary" (click)="openCreateDay()">
            Create Day 1
          </button>
        </div>

        <nav class="mobile-day-strip" *ngIf="itinerary?.days?.length" aria-label="Itinerary days"><button *ngFor="let day of itinerary?.days" type="button" [class.active]="mobileDayId === day.id" (click)="jumpToDay(day.id)">Day {{day.dayNumber}}<small>{{day.dayDate ? formatDate(day.dayDate) : 'Flexible'}}</small></button></nav>
        <div *ngIf="itinerary?.days?.length" class="days-list">
          <article *ngFor="let day of planningDays" class="day-card" [id]="'itinerary-day-'+day.id" [class.day-collapsed]="collapsedPlanDays.has(day.id)">
            <header class="day-header">
              <div class="day-title">
                <div class="day-number">Day {{ day.dayNumber }}</div>
                <div>
                  <h3>{{ day.title || ('Day ' + day.dayNumber) }}</h3>
                  <p>
                    {{ day.dayDate ? formatDate(day.dayDate) : 'Date not set' }}
                    <ng-container *ngIf="day.notes"> · {{ day.notes }}</ng-container>
                    <ng-container *ngIf="collapsedPlanDays.has(day.id)"> · {{ sortedItems(day).length }} {{ sortedItems(day).length === 1 ? 'activity' : 'activities' }}</ng-container>
                  </p>
                </div>
                <button type="button" class="day-collapse-toggle" (click)="togglePlanDay(day.id)" [attr.aria-expanded]="!collapsedPlanDays.has(day.id)" [attr.aria-label]="(collapsedPlanDays.has(day.id) ? 'Expand' : 'Collapse') + ' Day ' + day.dayNumber + ' activities'"><span class="material-symbols-outlined" aria-hidden="true">{{ collapsedPlanDays.has(day.id) ? 'expand_more' : 'expand_less' }}</span></button>
              </div>

              <div *ngIf="canEdit" class="day-actions">
                <button type="button" class="icon-btn" title="Edit day" (click)="openEditDay(day)">
                  <span class="material-symbols-outlined">edit</span>
                </button>
                <button type="button" class="icon-btn danger" title="Delete day" (click)="deleteDay(day)">
                  <span class="material-symbols-outlined">delete</span>
                </button>
                <button type="button" class="btn small primary" (click)="openAddActivity(day)">
                  <span class="material-symbols-outlined">add</span>
                  Add Activity
                </button>
              </div>
            </header>

            <div *ngIf="!sortedItems(day).length" class="day-empty">
              <span>No activities added for this day.</span>
              <button *ngIf="canEdit" type="button" (click)="openAddActivity(day)">
                + Add first activity
              </button>
            </div>

            <div *ngIf="sortedItems(day).length" class="activity-list">
              <div
                *ngFor="let item of sortedItems(day); let i = index"
                class="activity-row"
              >
                <div class="activity-time">
                  <strong>{{ formatTime(item.startTime) }}</strong>
                  <span *ngIf="item.endTime">to {{ formatTime(item.endTime) }}</span>
                </div>

                <div class="timeline">
                  <span class="dot"></span>
                  <span class="line"></span>
                </div>

                <div class="activity-main">
                  <div class="activity-title-row">
                    <div>
                      <h4>{{ item.title }}</h4>
                      <p *ngIf="item.placeName || item.location">
                        <span class="material-symbols-outlined">location_on</span>
                        {{ item.placeName || item.location || 'Location not set' }}
                      </p>
                    </div>

                    <div *ngIf="canEdit" class="activity-actions">
                      <button
                        type="button"
                        class="move-btn"
                        [disabled]="i === 0 || isReordering"
                        title="Move up"
                        (click)="moveActivity(day, i, -1)"
                      >
                        <span class="material-symbols-outlined">arrow_upward</span>
                      </button>
                      <button
                        type="button"
                        class="move-btn"
                        [disabled]="i === sortedItems(day).length - 1 || isReordering"
                        title="Move down"
                        (click)="moveActivity(day, i, 1)"
                      >
                        <span class="material-symbols-outlined">arrow_downward</span>
                      </button>
                      <button type="button" class="icon-btn" title="Edit activity" (click)="openEditActivity(item)">
                        <span class="material-symbols-outlined">edit</span>
                      </button>
                      <button type="button" class="icon-btn danger" title="Delete activity" (click)="deleteActivity(item)">
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </div>

                  <p *ngIf="item.description" class="description">{{ item.description }}</p>

                  <div class="activity-meta">
                    <span *ngIf="item.estimatedCost !== undefined && item.estimatedCost !== null">
                      <span class="material-symbols-outlined">currency_rupee</span>
                      {{ formatCurrency(item.estimatedCost) }}
                    </span>
                    <span *ngIf="item.placeName">
                      <span class="material-symbols-outlined">bookmark</span>
                      Saved place
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </ng-container>

      <div *ngIf="showMapPicker" class="modal-backdrop" (click)="closeMapPicker()">
        <div class="modal map-picker-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div>
              <h3>Select your stay on the map</h3>
              <p>Click the hotel, homestay, or starting point for the daily route.</p>
            </div>
            <button type="button" class="close-btn" (click)="closeMapPicker()">&times;</button>
          </div>
          <div #routeMapPicker class="route-map-picker" aria-label="Select starting location on map"></div>
          <div class="selected-coordinate" *ngIf="pendingMapLocation">
            <span class="material-symbols-outlined">location_on</span>
            Selected: {{ pendingMapLocation.latitude | number:'1.5-5' }}, {{ pendingMapLocation.longitude | number:'1.5-5' }}
          </div>
          <div class="modal-actions">
            <button type="button" class="btn secondary" (click)="closeMapPicker()">Cancel</button>
            <button type="button" class="btn primary" [disabled]="!pendingMapLocation" (click)="confirmMapLocation()">
              Use this location
            </button>
          </div>
        </div>
      </div>

      <div *ngIf="showDayModal" class="modal-backdrop">
        <div class="modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div>
              <h3>{{ editingDay ? 'Edit Day' : 'Add Itinerary Day' }}</h3>
              <p>Set the day number, date and optional notes.</p>
            </div>
            <button type="button" class="close-btn" (click)="closeDayModal()">&times;</button>
          </div>

          <div *ngIf="dayError" class="form-error">{{ dayError }}</div>

          <form [formGroup]="dayForm" (ngSubmit)="saveDay()">
            <div class="form-grid two">
              <label class="field">
                <span>Day Number *</span>
                <input
                  type="number"
                  min="1"
                  [max]="tripDurationDays"
                  formControlName="dayNumber"
                />
              </label>

              <label class="field">
                <span>Date *</span>
                <input
                  type="date"
                  [min]="trip.startDate"
                  [max]="trip.endDate"
                  formControlName="dayDate"
                />
              </label>
            </div>

            <label class="field">
              <span>Title</span>
              <input formControlName="title" maxlength="180" placeholder="Ooty sightseeing" />
            </label>

            <label class="field">
              <span>Notes</span>
              <textarea formControlName="notes" rows="3" placeholder="Optional day notes"></textarea>
            </label>

            <div class="modal-actions">
              <button type="button" class="btn secondary" (click)="closeDayModal()">Cancel</button>
              <button type="submit" class="btn primary" [disabled]="dayForm.invalid || isSavingDay">
                {{ isSavingDay ? 'Saving...' : (editingDay ? 'Save Day' : 'Add Day') }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <div *ngIf="showActivityModal" class="modal-backdrop">
        <div class="modal activity-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div>
              <h3>{{ editingItem ? 'Edit Activity' : 'Add Activity' }}</h3>
              <p>Plan time, place, cost and activity details.</p>
            </div>
            <button type="button" class="close-btn" (click)="closeActivityModal()">&times;</button>
          </div>

          <div *ngIf="activityError" class="form-error">{{ activityError }}</div>

          <form [formGroup]="activityForm" (ngSubmit)="saveActivity()">
            <label class="field">
              <span>Day *</span>
              <select formControlName="dayId" [disabled]="!!editingItem">
                <option *ngFor="let day of itinerary?.days" [value]="day.id">
                  Day {{ day.dayNumber }}{{ day.dayDate ? ' · ' + formatDate(day.dayDate) : '' }}
                </option>
              </select>
            </label>

            <label class="field">
              <span>Activity Name *</span>
              <input formControlName="title" maxlength="180" placeholder="Ooty Lake boating" />
            </label>

            <div class="form-grid two time-fields">
              <div class="field">
                <span>Start Time</span>
                <div class="time-picker">
                  <select formControlName="startHour" aria-label="Start hour">
                    <option value="">Hour</option>
                    <option *ngFor="let hour of hourOptions" [value]="hour">{{ hour }}</option>
                  </select>
                  <span class="time-separator">:</span>
                  <select formControlName="startMinute" aria-label="Start minute">
                    <option *ngFor="let minute of minuteOptions" [value]="minute">{{ minute }}</option>
                  </select>
                  <select formControlName="startPeriod" aria-label="Start AM or PM">
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                  </select>
                </div>
              </div>

              <div class="field">
                <span>End Time</span>
                <div class="time-picker">
                  <select formControlName="endHour" aria-label="End hour">
                    <option value="">Hour</option>
                    <option *ngFor="let hour of hourOptions" [value]="hour">{{ hour }}</option>
                  </select>
                  <span class="time-separator">:</span>
                  <select formControlName="endMinute" aria-label="End minute">
                    <option *ngFor="let minute of minuteOptions" [value]="minute">{{ minute }}</option>
                  </select>
                  <select formControlName="endPeriod" aria-label="End AM or PM">
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="form-grid two">
              <label class="field">
                <span>Saved Place</span>
                <select formControlName="placeId">
                  <option value="">No saved place</option>
                  <option *ngFor="let place of places" [value]="place.id">
                    {{ place.name }} · {{ formatCategory(place.category) }}
                  </option>
                </select>
              </label>

              <label class="field">
                <span>Location</span>
                <input formControlName="location" maxlength="255" placeholder="Custom location / address" />
              </label>
            </div>

            <label class="field">
              <span>Estimated Cost (₹)</span>
              <input type="number" min="0" step="1" formControlName="estimatedCost" />
            </label>

            <label class="field">
              <span>Description / Notes</span>
              <textarea formControlName="description" rows="3" placeholder="Optional activity notes"></textarea>
            </label>

            <div class="modal-actions">
              <button type="button" class="btn secondary" (click)="closeActivityModal()">Cancel</button>
              <button
                type="submit"
                class="btn primary"
                [disabled]="activityForm.invalid || isSavingActivity"
              >
                {{ isSavingActivity ? 'Saving...' : (editingItem ? 'Save Activity' : 'Add Activity') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  `,
  styles: [`
@use '../../../shared/styles/mobile-panels' as mobile;

    :host { display:block; }
    .planner { color:#0f172a; }
    .planner-toolbar { display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; margin-bottom:1rem; }
    .planner-toolbar h2 { margin:.15rem 0 .25rem; font-size:1.15rem; }
    .planner-toolbar p { margin:0; color:#64748b; font-size:.82rem; }
    .eyebrow { color:#0f766e; font-size:.66rem; font-weight:850; letter-spacing:.08em; }
    .btn { display:inline-flex; align-items:center; justify-content:center; gap:.35rem; padding:.62rem .9rem; border:0; border-radius:9px; font-weight:800; cursor:pointer; }
    .btn.primary { color:#fff; background:#0f766e; }
    .btn.secondary { color:#334155; background:#e2e8f0; }
    .btn.small { padding:.48rem .68rem; font-size:.75rem; }
    .btn:disabled { opacity:.55; cursor:not-allowed; }
    .summary-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.75rem; margin-bottom:1rem; }
    .summary-grid article { padding:.9rem 1rem; border:1px solid #e2e8f0; border-radius:12px; background:#fff; }
    .summary-grid span { display:block; color:#64748b; font-size:.68rem; font-weight:800; text-transform:uppercase; }
    .summary-grid strong { display:block; margin-top:.35rem; font-size:1.05rem; }
    .route-planner-card { margin-bottom:1rem; padding:1rem; border:1px solid #bfe6e0; border-radius:16px; background:linear-gradient(145deg,#fff,#f8fbff); box-shadow:0 10px 28px rgba(15, 118, 110,.08); }
    .route-planner-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; }
    .route-planner-heading h3 { margin:.15rem 0 .25rem; font-size:1rem; }
    .route-planner-heading p { margin:0; max-width:680px; color:#64748b; font-size:.76rem; line-height:1.5; }
    .optimize-btn { flex:0 0 auto; color:#fff; background:var(--tm-gradient-brand); box-shadow:0 6px 14px rgba(15, 118, 110,.22); }
    .route-controls { display:flex; align-items:flex-end; gap:.65rem; margin-top:.9rem; padding:.75rem; border-radius:11px; background:#effaf8; }
    .route-start-field { display:flex; flex:1; flex-direction:column; gap:.3rem; color:#334155; font-size:.69rem; font-weight:800; }
    .route-start-field select { width:100%; min-height:40px; padding:.55rem .65rem; border:1px solid #99d8cf; border-radius:8px; color:#0f172a; background:#fff; font:inherit; font-weight:650; }
    .location-btn { display:inline-flex; align-items:center; justify-content:center; gap:.35rem; min-height:40px; padding:.55rem .7rem; border:1px solid #99d8cf; border-radius:8px; color:#115e59; background:#fff; font-size:.68rem; font-weight:800; cursor:pointer; }
    .location-btn:disabled { opacity:.55; cursor:not-allowed; }
    .location-btn .material-symbols-outlined { font-size:1rem; }
    .map-select-btn { color:#115e6b; border-color:#99d8cf; }
    .route-message,.route-start-prompt { margin-top:.7rem; padding:.65rem .75rem; border-radius:9px; color:#166534; background:#f0fdf4; font-size:.72rem; }
    .route-message.error { color:#991b1b; background:#fef2f2; }
    .route-start-prompt { display:flex; align-items:center; gap:.4rem; color:#854d0e; background:#fffbeb; }
    .route-start-prompt .material-symbols-outlined { font-size:1rem; }
    .day-routes { display:flex; flex-direction:column; gap:.8rem; margin-top:.8rem; }
    .day-route-card { --route-color:#0f766e; --route-dark:#134e4a; --route-soft:#e0f5f2; overflow:hidden; border:1px solid color-mix(in srgb,var(--route-color) 28%,white); border-radius:16px; background:#fff; }
    .day-route-card.day-even { --route-color:#14707d; --route-dark:#0b3c49; --route-soft:#e8f6f4; }
    .day-route-card > header { display:flex; align-items:center; justify-content:space-between; gap:.75rem; padding:.78rem 1rem; color:#fff; background:linear-gradient(115deg,var(--route-dark),var(--route-color)); }
    .day-route-card > header span { font-size:.6rem; font-weight:900; letter-spacing:.09em; }
    .day-route-card > header h4 { margin:.15rem 0 0; font-size:.86rem; }
    .route-totals { display:flex; flex-direction:column; align-items:flex-end; white-space:nowrap; }
    .route-totals strong { font-size:.82rem; }
    .route-totals span { opacity:.85; font-size:.62rem !important; letter-spacing:0 !important; }
    .route-infographic { position:relative; overflow:hidden; padding:.8rem; background:linear-gradient(180deg,rgba(255,255,255,.72),rgba(240,253,244,.78)),radial-gradient(circle at 15% 78%,#86efac 0 8%,transparent 9%),radial-gradient(circle at 88% 12%,#bfe6e0 0 12%,transparent 13%),repeating-linear-gradient(32deg,transparent 0 55px,rgba(148,163,184,.13) 56px 59px,transparent 60px 105px); }
    .route-infographic::after { position:absolute; right:-8%; bottom:-72px; left:-8%; height:125px; pointer-events:none; content:''; background:linear-gradient(155deg,#bbf7d0 40%,#86efac 41% 58%,#4ade80 59%); clip-path:polygon(0 60%,12% 30%,24% 58%,39% 18%,50% 55%,63% 27%,78% 62%,91% 25%,100% 52%,100% 100%,0 100%); opacity:.48; }
    .route-summary { position:relative; z-index:1; display:flex; align-items:center; gap:.35rem; overflow-x:auto; padding:.45rem .55rem; border-left:4px solid var(--route-color); color:#334155; background:rgba(255,255,255,.82); font-size:.62rem; white-space:nowrap; scrollbar-width:thin; }
    .route-summary strong { padding:.18rem .35rem; border-radius:4px; color:#fff; background:var(--route-color); letter-spacing:.05em; }
    .route-summary b { color:var(--route-color); }
    .photo-route { position:relative; z-index:1; display:flex; align-items:center; gap:.35rem; overflow-x:auto; min-height:205px; padding:1rem .55rem .75rem; scrollbar-color:var(--route-color) transparent; }
    .photo-stop { display:flex; flex:0 0 116px; min-width:0; flex-direction:column; align-items:center; text-align:center; }
    .photo-ring { position:relative; display:grid; width:96px; height:96px; place-items:center; overflow:visible; border:5px solid var(--route-color); border-radius:50%; color:var(--route-color); background:linear-gradient(145deg,#d5f0ec,#fef3c7); box-shadow:0 7px 18px rgba(15,23,42,.2),0 0 0 3px #fff; }
    .photo-ring > img { position:absolute; inset:0; width:100%; height:100%; border-radius:50%; object-fit:cover; }
    .photo-ring > .material-symbols-outlined { font-size:2.25rem; }
    .photo-fallback { color:#15803d; }
    .photo-number { position:absolute; top:-9px; left:-9px; z-index:2; display:grid; width:27px; height:27px; place-items:center; border:3px solid #fff; border-radius:50%; color:#fff; background:var(--route-color); font-size:.69rem; box-shadow:0 3px 8px rgba(15,23,42,.25); }
    .photo-stop small { margin-top:.52rem; color:var(--route-color); font-size:.55rem; font-weight:950; letter-spacing:.08em; }
    .photo-stop strong { display:-webkit-box; overflow:hidden; margin-top:.12rem; color:#172554; font-size:.66rem; line-height:1.25; -webkit-box-orient:vertical; -webkit-line-clamp:2; }
    .stay-photo-stop .photo-ring { border-style:dashed; color:#fff; background:linear-gradient(145deg,var(--route-dark),var(--route-color)); }
    .photo-leg { display:grid; flex:0 0 62px; grid-template-columns:1fr 1fr; align-items:center; color:var(--route-dark); text-align:center; }
    .photo-leg strong,.photo-leg small { grid-column:1/-1; font-size:.55rem; white-space:nowrap; }
    .photo-leg .material-symbols-outlined { grid-column:1/-1; width:100%; color:var(--route-color); font-size:1.65rem; }
    .map-note { position:relative; z-index:1; display:flex; align-items:center; justify-content:flex-end; gap:.25rem; padding:.35rem .15rem 0; pointer-events:none; color:#475569; font-size:.58rem; text-align:right; }
    .map-note .material-symbols-outlined { font-size:.78rem; }
    .day-route-empty { margin:.75rem; padding:1rem; border:1px dashed #cbd5e1; border-radius:10px; color:#64748b; background:#f8fafc; font-size:.72rem; text-align:center; }
    .google-route-link { position:relative; z-index:5; display:flex; width:calc(100% - 1.5rem); box-sizing:border-box; align-items:center; justify-content:center; gap:.35rem; margin:.1rem .75rem .75rem; padding:.58rem .7rem; border:1px solid #bbf7d0; border-radius:9px; color:#166534; background:#f0fdf4; font:inherit; font-size:.68rem; font-weight:850; text-decoration:none; cursor:pointer; }
    .google-route-link:hover { border-color:#4ade80; background:#dcfce7; }
    .google-route-link .material-symbols-outlined { font-size:.95rem; }
    .state-card,.empty-card { display:flex; align-items:center; justify-content:center; gap:.75rem; min-height:180px; padding:1.2rem; border:1px solid #e2e8f0; border-radius:14px; background:#fff; text-align:center; }
    .state-card.error { color:#b91c1c; }
    .state-card.error p { margin:.2rem 0 0; color:#64748b; }
    .empty-card { flex-direction:column; }
    .empty-card .material-symbols-outlined { color:#99d8cf; font-size:2.7rem; }
    .empty-card h3 { margin:0; }
    .empty-card p { margin:0 0 .5rem; color:#64748b; }
    .spinner { width:28px; height:28px; border:3px solid #d5f0ec; border-top-color:#0f766e; border-radius:50%; animation:spin .75s linear infinite; }
    @keyframes spin { to { transform:rotate(360deg); } }
    .days-list { display:flex; flex-direction:column; gap:.9rem; }
    .day-card { overflow:hidden; border:1px solid #e2e8f0; border-radius:14px; background:#fff; box-shadow:0 5px 18px rgba(15,23,42,.035); }
    .day-header { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:1rem 1.1rem; border-bottom:1px solid #eef2f7; background:#f8fafc; }
    .day-title { display:flex; align-items:center; gap:.8rem; }
    .day-number { padding:.42rem .58rem; color:#115e59; background:#d5f0ec; border-radius:8px; font-size:.72rem; font-weight:850; white-space:nowrap; }
    .day-title h3 { margin:0; font-size:.95rem; }
    .day-title p { margin:.2rem 0 0; color:#64748b; font-size:.72rem; }
    .day-actions,.activity-actions { display:flex; align-items:center; gap:.35rem; }
    .icon-btn,.move-btn { display:grid; place-items:center; width:32px; height:32px; border:0; border-radius:8px; color:#475569; background:#fff; cursor:pointer; }
    .icon-btn:hover,.move-btn:hover { background:#e2e8f0; }
    .icon-btn.danger { color:#dc2626; }
    .move-btn:disabled { opacity:.35; cursor:not-allowed; }
    .icon-btn .material-symbols-outlined,.move-btn .material-symbols-outlined { font-size:1rem; }
    .day-empty { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:1.1rem; color:#64748b; font-size:.8rem; }
    .day-empty button { border:0; color:#0f766e; background:transparent; font-weight:800; cursor:pointer; }
    .activity-list { padding:.3rem 1.1rem .7rem; }
    .activity-row { display:grid; grid-template-columns:82px 22px minmax(0,1fr); gap:.65rem; padding-top:.85rem; }
    .activity-time { display:flex; flex-direction:column; align-items:flex-end; gap:.15rem; color:#64748b; font-size:.68rem; }
    .activity-time strong { color:#334155; font-size:.72rem; }
    .timeline { position:relative; display:flex; justify-content:center; }
    .dot { position:relative; z-index:2; width:8px; height:8px; margin-top:.25rem; border-radius:50%; background:#0f766e; }
    .line { position:absolute; top:.75rem; bottom:-.85rem; width:1px; background:#d5f0ec; }
    .activity-row:last-child .line { display:none; }
    .activity-main { padding-bottom:.9rem; }
    .activity-title-row { display:flex; align-items:flex-start; justify-content:space-between; gap:.8rem; }
    .activity-title-row h4 { margin:0; font-size:.86rem; }
    .activity-title-row p { display:flex; align-items:center; gap:.2rem; margin:.25rem 0 0; color:#64748b; font-size:.7rem; }
    .activity-title-row p .material-symbols-outlined { font-size:.85rem; }
    .description { margin:.45rem 0 0; color:#475569; font-size:.75rem; line-height:1.45; }
    .activity-meta { display:flex; flex-wrap:wrap; gap:.55rem; margin-top:.5rem; }
    .activity-meta span { display:inline-flex; align-items:center; gap:.15rem; color:#64748b; font-size:.66rem; }
    .activity-meta .material-symbols-outlined { font-size:.8rem; color:#0f766e; }
    .modal-backdrop { position:fixed; inset:0; z-index:3000; display:flex; align-items:center; justify-content:center; padding:1rem; background:rgba(15,23,42,.62); backdrop-filter:blur(5px); }
    .map-picker-modal { width:min(760px,96vw); }
    .route-map-picker { width:100%; height:min(55vh,430px); margin-top:.8rem; overflow:hidden; border:1px solid #bfe6e0; border-radius:12px; background:#e2e8f0; }
    .selected-coordinate { display:flex; align-items:center; gap:.35rem; margin-top:.65rem; padding:.55rem .65rem; border-radius:8px; color:#166534; background:#f0fdf4; font-size:.72rem; font-weight:750; }
    .selected-coordinate .material-symbols-outlined { font-size:1rem; }
    :host ::ng-deep .route-picker-pin { display:grid; width:34px !important; height:34px !important; margin:-30px 0 0 -17px !important; place-items:center; border:3px solid #fff; border-radius:50% 50% 50% 0; color:#fff; background:#dc2626; box-shadow:0 4px 12px rgba(15,23,42,.35); font-size:18px; transform:rotate(-45deg); }
    :host ::ng-deep .route-picker-pin span { transform:rotate(45deg); }
    .modal { width:min(100%,560px); max-height:92vh; overflow:auto; padding:1.35rem; border-radius:16px; background:#fff; box-shadow:0 22px 50px rgba(15,23,42,.22); }
    .activity-modal { width:min(100%,680px); }
    .modal-header { display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; margin-bottom:1rem; }
    .modal-header h3 { margin:0; }
    .modal-header p { margin:.2rem 0 0; color:#64748b; font-size:.78rem; }
    .close-btn { border:0; color:#64748b; background:transparent; font-size:1.7rem; cursor:pointer; }
    .form-error { margin-bottom:.8rem; padding:.7rem .8rem; border-radius:8px; color:#b91c1c; background:#fee2e2; font-size:.78rem; }
    .field { display:flex; flex-direction:column; gap:.3rem; margin-bottom:.8rem; color:#334155; font-size:.75rem; font-weight:750; }
    .field input,.field select,.field textarea { width:100%; box-sizing:border-box; padding:.65rem .72rem; border:1px solid #cbd5e1; border-radius:8px; color:#0f172a; background:#fff; font:inherit; font-weight:500; }
    .field input:focus,.field select:focus,.field textarea:focus { outline:2px solid #bfe6e0; border-color:#0f766e; }
    .form-grid.two { display:grid; grid-template-columns:1fr 1fr; gap:.75rem; }
    .time-picker { display:grid; grid-template-columns:minmax(70px,1fr) auto minmax(72px,1fr) minmax(76px,1fr); align-items:center; gap:.35rem; }
    .time-picker select { min-width:0; }
    .time-separator { color:#64748b; font-weight:850; text-align:center; }
    .modal-actions { display:flex; justify-content:flex-end; gap:.6rem; margin-top:1rem; }
    @media(max-width:700px){
      .planner-toolbar,.day-header,.activity-title-row { align-items:stretch; flex-direction:column; }
      .summary-grid { grid-template-columns:1fr; }
      .route-planner-heading,.route-controls { align-items:stretch; flex-direction:column; }
      .optimize-btn,.location-btn { width:100%; }
      .day-route-card > header { align-items:flex-start; }
      .photo-route { min-height:185px; padding-inline:.1rem; }
      .photo-stop { flex-basis:104px; }
      .photo-ring { width:82px; height:82px; }
      .day-actions { flex-wrap:wrap; }
      .activity-row { grid-template-columns:62px 18px minmax(0,1fr); }
      .form-grid.two { grid-template-columns:1fr; gap:0; }
      .activity-actions { justify-content:flex-end; }
    }

@include mobile.panels;
.mobile-route-toggle { display:none; }
@media(max-width:760px) {
 .mobile-route-toggle { display:flex; align-items:center; justify-content:space-between; width:100%; padding:12px 14px; border:1px solid #d5f0ec; border-radius:12px; background:#effaf8; color:#0f766e; font:inherit; font-weight:700; margin:14px 0; }
 .route-planner-card { display:none; }
 .route-planner-card.mobile-route-open { display:block; }
 .day-card { padding:14px; border-radius:16px; }
 .day-header { gap:8px; }
 .day-title h3 { font-size:16px; }
 .activity-row { gap:8px; }
 .activity-title-row h4 { font-size:14px; }
 .activity-meta { font-size:11px; }
 .description { font-size:12px; line-height:1.6; }
}

.mobile-day-strip { display:none; }
@media(max-width:760px) {
 .mobile-day-strip { display:flex; gap:8px; overflow-x:auto; margin-bottom:16px; padding-bottom:4px; }
 .mobile-day-strip button { flex:0 0 80px; display:grid; gap:4px; min-height:52px; border:1px solid #e2e8f0; border-radius:12px; padding:8px; background:white; color:#334155; font:inherit; font-size:13px; font-weight:700; cursor:pointer; }
 .mobile-day-strip small { font-size:10px; color:#64748b; font-weight:400; }
 .mobile-day-strip button.active { color:#0f766e; background:#effaf8; border-color:#0f766e; }
 .day-card { border:0; border-radius:16px; box-shadow:0 4px 16px #0f766e08; scroll-margin-top:16px; }
 .activity-card { border-radius:12px; background:#f8fafc; }
}


@media(max-width:760px) {
 .time-picker { grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) minmax(0,1fr); }
 .time-picker select { padding-inline:4px; }
 .activity-row { grid-template-columns:50px 12px minmax(0,1fr); gap:6px; }
 .activity-content, .activity-card, .activity-details, .day-route-card { min-width:0; }
 .route-controls, .route-start-field { min-width:0; max-width:100%; }
 .day-route-card > header { flex-wrap:wrap; }
 .route-totals { align-items:flex-start; white-space:normal; }
 .day-header, .activity-actions, .day-actions { flex-wrap:wrap; }
 .route-summary, .photo-route { max-width:100%; min-width:0; }
}
.day-focus{display:grid;gap:6px;max-width:440px;margin:12px 0}.day-focus select{min-height:44px;max-width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px}.road-summary{padding:12px;background:#effaf8;border-radius:10px;font-size:12px}.road-summary p{font-size:11px}.road-summary li{margin-bottom:8px}.numbered-stops{list-style:none;padding:0;display:grid;gap:10px;margin:12px 0}.numbered-stops li{display:flex;align-items:center;gap:10px;min-width:0}.numbered-stops b{display:grid;place-items:center;flex:0 0 30px;height:30px;border-radius:50%;color:white;background:#0f766e}.numbered-stops .stay b{background:#166534}.numbered-stops span{font-size:13px;overflow-wrap:anywhere}.numbered-stops small{display:block;font-size:11px;color:#64748b;margin-top:2px}.route-distance-note{font-size:11px;color:#64748b;margin:8px 0}.set-on-map{margin-left:8px;min-height:32px;padding:0 10px;border:1px solid #0f766e;border-radius:8px;background:#fff;color:#0f766e;font-weight:700;cursor:pointer}.unmapped-stops{display:grid;gap:4px;font-size:12px;padding:10px;background:#fffbeb;border-radius:8px}.route-leg-link{display:block;overflow-wrap:anywhere;font-size:12px;padding:10px 0;min-height:44px;box-sizing:border-box}
`]
})
export class ItineraryPlannerComponent implements OnInit, OnChanges, OnDestroy {
  mobileRouteOpen=true;
  collapsedRouteDays=new Set<number>();
  trackRoutePlan=(_:number,plan:DayRoutePlan)=>plan.day.id;
  toggleRouteDay(dayId:number):void {
    const next=new Set(this.collapsedRouteDays);
    if(!next.delete(dayId))next.add(dayId);
    this.collapsedRouteDays=next;
  }
  /** Day activity cards collapse to their header, like the route cards above. */
  collapsedPlanDays=new Set<number>();
  togglePlanDay(dayId:number):void {
    const next=new Set(this.collapsedPlanDays);
    if(!next.delete(dayId))next.add(dayId);
    this.collapsedPlanDays=next;
  }
  selectedPlanningDayId=0;
  private roadRequests=new Subscription();
  loadingRoad:Record<number,boolean>={};
  private roadResults:Record<number,{signature:string;value:RoadEstimate}>={};
  get planningDays():ItineraryDay[] {const days=this.itinerary?.days || [];return this.selectedPlanningDayId?days.filter(d=>d.id===this.selectedPlanningDayId):days;}
  private roadSignature(plan:DayRoutePlan):string {return JSON.stringify(plan.stops.map(p=>[p.latitude,p.longitude]));}
  roadEstimate(plan:DayRoutePlan):RoadEstimate|null {const stored=this.roadResults[plan.day.id];return stored?.signature===this.roadSignature(plan)?stored.value:null;}
  estimateDayDrive(plan:DayRoutePlan):void {
    if(this.loadingRoad[plan.day.id]||plan.stops.length<2||plan.stops.length>25)return;
    const signature=this.roadSignature(plan),generation=this.loadGeneration;this.loadingRoad[plan.day.id]=true;
    this.roadRequests.add(this.itineraryService.estimateDrive(plan.stops.map(p=>({latitude:p.latitude,longitude:p.longitude}))).subscribe({
      next:value=>{if(generation!==this.loadGeneration)return;this.loadingRoad[plan.day.id]=false;
        const current=this.dayRoutePlans.find(p=>p.day.id===plan.day.id);
        if(current&&this.roadSignature(current)===signature)this.roadResults[plan.day.id]={signature,value};},
      error:()=>{if(generation!==this.loadGeneration)return;this.loadingRoad[plan.day.id]=false;this.roadResults[plan.day.id]={signature,value:{available:false,distanceKm:null,durationMinutes:null,legs:[],path:[],message:'Driving estimate unavailable. Open the route in Maps.'}};}
    }));
  }
  private loadGeneration=0;
  ngOnDestroy():void {this.roadRequests.unsubscribe();this.loadGeneration++;this.closeMapPicker();}

  private readonly fb = inject(FormBuilder);
  private readonly itineraryService = inject(ItineraryService);
  private readonly placeService = inject(PlaceService);

  @Input({ required: true }) tripId = 0;
  @Input({ required: true }) trip!: Trip;
  @Input() canEdit = false;
  @Output() itineraryChanged = new EventEmitter<void>();
  @ViewChild('routeMapPicker') routeMapPickerElement?: ElementRef<HTMLDivElement>;

  mobileDayId = 0;
  jumpToDay(id:number):void { this.selectedPlanningDayId=id;this.mobileDayId=id; document.getElementById('itinerary-day-'+id)?.scrollIntoView({behavior:'smooth',block:'start'}); }
  itinerary: TripItinerary | null = null;
  places: Place[] = [];
  pickingItem: ItineraryItem | null = null;
  pickError = '';

  /** The saved place behind an itinerary item, whether or not it has coordinates yet. */
  placeOf(item: ItineraryItem): Place | undefined {
    return item.placeId == null ? undefined : this.places.find((place) => place.id === item.placeId);
  }
  startPick(item: ItineraryItem): void { this.pickError = ''; this.pickingItem = item; }
  /** Opens the picker near the trip's other mapped places, else wide over India. */
  pickCentre(): { latitude: number; longitude: number } | null {
    const near = this.mappedPlaces[0];
    return near ? { latitude: Number(near.latitude), longitude: Number(near.longitude) } : null;
  }
  onPicked(at: { latitude: number; longitude: number }): void {
    const item = this.pickingItem, place = item ? this.placeOf(item) : undefined;
    if (!item || !place) { this.pickingItem = null; return; }
    this.placeService.updatePlace(this.tripId, place.id, {
      name: place.name, category: place.category, estimatedCost: place.estimatedCost, notes: place.notes,
      latitude: at.latitude, longitude: at.longitude
    }).subscribe({
      next: (updated) => { this.places = this.places.map((entry) => entry.id === updated.id ? updated : entry); this.pickingItem = null; this.itineraryChanged.emit(); },
      error: (err) => { this.pickError = err?.error?.message || 'Could not save this location. Try again.'; this.pickingItem = null; }
    });
  }

  isLoading = true;
  loadError = '';
  isSavingDay = false;
  isSavingActivity = false;
  isReordering = false;
  isOptimizing = false;
  isLocating = false;

  routeStartPlaceId = '';
  currentLocation: (RouteCoordinate & { name: string }) | null = null;
  mapSelectedLocation: (RouteCoordinate & { name: string }) | null = null;
  pendingMapLocation: RouteCoordinate | null = null;
  showMapPicker = false;
  private routePickerMap?: L.Map;
  private routePickerMarker?: L.Marker;
  routeMessage = '';
  routeMessageIsError = false;

  showDayModal = false;
  showActivityModal = false;
  editingDay: ItineraryDay | null = null;
  editingItem: ItineraryItem | null = null;
  dayError = '';
  activityError = '';

  dayForm = this.fb.group({
    dayNumber: [1, [Validators.required, Validators.min(1)]],
    dayDate: ['', Validators.required],
    title: ['', Validators.maxLength(180)],
    notes: ['']
  });

  activityForm = this.fb.group({
    dayId: [0, [Validators.required, Validators.min(1)]],
    title: ['', [Validators.required, Validators.maxLength(180)]],
    startHour: [''],
    startMinute: ['00'],
    startPeriod: ['AM'],
    endHour: [''],
    endMinute: ['00'],
    endPeriod: ['AM'],
    placeId: [''],
    location: ['', Validators.maxLength(255)],
    estimatedCost: [0, Validators.min(0)],
    description: ['']
  });

  readonly hourOptions = Array.from({ length: 12 }, (_, index) => index + 1);
  readonly minuteOptions = Array.from({ length: 60 }, (_, index) =>
    String(index).padStart(2, '0')
  );

  ngOnInit(): void {
    this.loadAll();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tripId'] && !changes['tripId'].firstChange && this.tripId > 0) {
      this.loadAll();
    }
  }

  get tripDurationDays(): number {
    if (!this.trip) return 1;
    const start = new Date(`${this.trip.startDate}T00:00:00`);
    const end = new Date(`${this.trip.endDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
    return Math.max(1, Math.floor((end.getTime() - start.getTime()) / 86400000) + 1);
  }

  get mappedPlaces(): Place[] {
    return this.places.filter((place) => this.hasCoordinates(place));
  }

  get itineraryHasMappedPlaces(): boolean {
    return (this.itinerary?.days ?? []).some((day) =>
      (day.items ?? []).some((item) => this.placeForItem(item) !== undefined)
    );
  }

  get routeStart(): RouteStop | null {
    if (this.routeStartPlaceId === 'MAP_LOCATION' && this.mapSelectedLocation) {
      return {
        id: 'map-location',
        ...this.mapSelectedLocation,
        isStay: true
      };
    }
    if (this.routeStartPlaceId === 'CURRENT_LOCATION' && this.currentLocation) {
      return {
        id: 'current-location',
        name: this.currentLocation.name,
        latitude: this.currentLocation.latitude,
        longitude: this.currentLocation.longitude,
        isStay: true
      };
    }

    const placeId = Number(this.routeStartPlaceId);
    const place = this.mappedPlaces.find((entry) => entry.id === placeId);
    if (!place) return null;

    return {
      id: `place-${place.id}`,
      name: place.name,
      imageUrl: this.placeImage(place),
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
      isStay: true
    };
  }

  get dayRoutePlans(): DayRoutePlan[] {
    const start = this.routeStart;
    if (!start) return [];
    return [...this.planningDays]
      .sort((left, right) => left.dayNumber - right.dayNumber)
      .map((day) => this.buildDayRoutePlan(day, start));
  }

  loadAll(): void {
    if (!this.tripId) return;

    this.roadRequests.unsubscribe();this.roadRequests=new Subscription();this.roadResults={};this.loadingRoad={};this.selectedPlanningDayId=0;
    this.isLoading = true;
    this.loadError = '';
    this.closeMapPicker();
    this.currentLocation=null;
    this.mapSelectedLocation=null;
    this.routeStartPlaceId='';
    const requestedTripId=this.tripId,generation=++this.loadGeneration;

    this.itineraryService.getItinerary(this.tripId).subscribe({
      next: (itinerary) => {
        if(this.tripId!==requestedTripId||generation!==this.loadGeneration)return;
        this.itinerary = itinerary;
        this.isLoading = false;
      },
      error: (err) => {
        if(this.tripId!==requestedTripId||generation!==this.loadGeneration)return;
        this.itinerary = null;
        this.loadError = err?.error?.message || 'Please try again.';
        this.isLoading = false;
      }
    });

    this.placeService.getPlaces(this.tripId).subscribe({
      next: (places) => {
        if(this.tripId!==requestedTripId||generation!==this.loadGeneration)return;
        this.places = places ?? [];
        this.restoreRouteStart();
      },
      error: () => {
        if(this.tripId!==requestedTripId||generation!==this.loadGeneration)return;
        this.places = [];
      }
    });
  }

  sortedItems(day: ItineraryDay): ItineraryItem[] {
    return [...(day.items ?? [])].sort((a, b) => {
      const orderCompare = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
      if (orderCompare !== 0) return orderCompare;
      return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });
  }

  openCreateDay(): void {
    if (!this.canEdit) return;

    const used = new Set((this.itinerary?.days ?? []).map((day) => day.dayNumber));
    let dayNumber = 1;
    while (used.has(dayNumber) && dayNumber < this.tripDurationDays) {
      dayNumber++;
    }

    this.editingDay = null;
    this.dayError = '';
    this.dayForm.reset({
      dayNumber,
      dayDate: this.dateForDay(dayNumber),
      title: '',
      notes: ''
    });
    this.showDayModal = true;
  }

  openEditDay(day: ItineraryDay): void {
    if (!this.canEdit) return;

    this.editingDay = day;
    this.dayError = '';
    this.dayForm.reset({
      dayNumber: day.dayNumber,
      dayDate: day.dayDate || this.dateForDay(day.dayNumber),
      title: day.title || '',
      notes: day.notes || ''
    });
    this.showDayModal = true;
  }

  closeDayModal(): void {
    if (this.isSavingDay) return;
    this.showDayModal = false;
    this.editingDay = null;
    this.dayError = '';
  }

  saveDay(): void {
    if (!this.canEdit || this.dayForm.invalid) return;

    const value = this.dayForm.getRawValue();
    const dayNumber = Number(value.dayNumber);

    if (dayNumber > this.tripDurationDays) {
      this.dayError = `Day number cannot exceed this trip's ${this.tripDurationDays} days.`;
      return;
    }

    if (!value.dayDate || value.dayDate < this.trip.startDate || value.dayDate > this.trip.endDate) {
      this.dayError = 'Day date must be within the trip dates.';
      return;
    }

    const request = {
      dayNumber,
      dayDate: value.dayDate,
      title: value.title?.trim() || undefined,
      notes: value.notes?.trim() || undefined
    };

    this.isSavingDay = true;
    this.dayError = '';

    const operation = this.editingDay
      ? this.itineraryService.updateDay(this.tripId, this.editingDay.id, request)
      : this.itineraryService.createDay(this.tripId, request);

    operation.subscribe({
      next: () => {
        this.isSavingDay = false;
        this.closeDayModal();
        this.reloadAfterChange();
      },
      error: (err) => {
        this.isSavingDay = false;
        this.dayError = err?.error?.message || 'Unable to save itinerary day.';
      }
    });
  }

  deleteDay(day: ItineraryDay): void {
    if (!this.canEdit) return;

    const activityCount = day.items?.length ?? 0;
    const message = activityCount > 0
      ? `Delete Day ${day.dayNumber} and its ${activityCount} activit${activityCount === 1 ? 'y' : 'ies'}?`
      : `Delete Day ${day.dayNumber}?`;

    if (!window.confirm(message)) return;

    this.itineraryService.deleteDay(this.tripId, day.id).subscribe({
      next: () => this.reloadAfterChange(),
      error: (err) => {
        this.loadError = err?.error?.message || 'Unable to delete itinerary day.';
      }
    });
  }

  openAddActivity(day?: ItineraryDay): void {
    if (!this.canEdit) return;

    const targetDay = day ?? this.itinerary?.days?.[0];
    if (!targetDay) {
      this.openCreateDay();
      return;
    }

    this.editingItem = null;
    this.activityError = '';
    this.activityForm.reset({
      dayId: targetDay.id,
      title: '',
      startHour: '',
      startMinute: '00',
      startPeriod: 'AM',
      endHour: '',
      endMinute: '00',
      endPeriod: 'AM',
      placeId: '',
      location: '',
      estimatedCost: 0,
      description: ''
    });
    this.showActivityModal = true;
  }

  openEditActivity(item: ItineraryItem): void {
    if (!this.canEdit) return;

    this.editingItem = item;
    this.activityError = '';

    const start = this.to12HourParts(item.startTime);
    const end = this.to12HourParts(item.endTime);

    this.activityForm.reset({
      dayId: item.dayId,
      title: item.title,
      startHour: start.hour,
      startMinute: start.minute,
      startPeriod: start.period,
      endHour: end.hour,
      endMinute: end.minute,
      endPeriod: end.period,
      placeId: item.placeId ? String(item.placeId) : '',
      location: item.location || '',
      estimatedCost: item.estimatedCost ?? 0,
      description: item.description || ''
    });
    this.showActivityModal = true;
  }

  closeActivityModal(): void {
    if (this.isSavingActivity) return;
    this.showActivityModal = false;
    this.editingItem = null;
    this.activityError = '';
  }

  saveActivity(): void {
    if (!this.canEdit || this.activityForm.invalid) return;

    const value = this.activityForm.getRawValue();
    const startTime = this.to24HourTime(
      value.startHour,
      value.startMinute,
      value.startPeriod
    );
    const endTime = this.to24HourTime(
      value.endHour,
      value.endMinute,
      value.endPeriod
    );

    if (endTime && !startTime) {
      this.activityError = 'Please select a start time before setting the end time.';
      return;
    }

    if (startTime && endTime && this.timeToMinutes(endTime) < this.timeToMinutes(startTime)) {
      this.activityError = 'End time cannot be before start time.';
      return;
    }

    const request: CreateItineraryItemRequest | UpdateItineraryItemRequest = {
      placeId: value.placeId ? Number(value.placeId) : undefined,
      title: value.title!.trim(),
      description: value.description?.trim() || undefined,
      startTime,
      endTime,
      location: value.location?.trim() || undefined,
      estimatedCost: Number(value.estimatedCost ?? 0),
      displayOrder: this.editingItem?.displayOrder ?? this.nextDisplayOrder(Number(value.dayId))
    };

    this.isSavingActivity = true;
    this.activityError = '';

    const operation = this.editingItem
      ? this.itineraryService.updateItem(this.tripId, this.editingItem.id, request)
      : this.itineraryService.createItem(this.tripId, Number(value.dayId), request);

    operation.subscribe({
      next: () => {
        this.isSavingActivity = false;
        this.closeActivityModal();
        this.reloadAfterChange();
      },
      error: (err) => {
        this.isSavingActivity = false;
        this.activityError = err?.error?.message || 'Unable to save activity.';
      }
    });
  }

  deleteActivity(item: ItineraryItem): void {
    if (!this.canEdit) return;
    if (!window.confirm(`Delete "${item.title}" from the itinerary?`)) return;

    this.itineraryService.deleteItem(this.tripId, item.id).subscribe({
      next: () => this.reloadAfterChange(),
      error: (err) => {
        this.loadError = err?.error?.message || 'Unable to delete activity.';
      }
    });
  }

  moveActivity(day: ItineraryDay, index: number, direction: -1 | 1): void {
    if (!this.canEdit || this.isReordering) return;

    const items = this.sortedItems(day);
    const target = index + direction;
    if (target < 0 || target >= items.length) return;

    [items[index], items[target]] = [items[target], items[index]];

    this.isReordering = true;
    this.itineraryService.reorder(this.tripId, {
      items: items.map((item, itemIndex) => ({
        itemId: item.id,
        displayOrder: itemIndex + 1
      }))
    }).subscribe({
      next: (itinerary) => {
        this.itinerary = itinerary;
        this.isReordering = false;
        this.itineraryChanged.emit();
      },
      error: (err) => {
        this.isReordering = false;
        this.loadError = err?.error?.message || 'Unable to reorder activities.';
      }
    });
  }

  selectRouteStart(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.routeStartPlaceId = select.value;
    this.routeMessage = '';
    this.routeMessageIsError = false;

    try {
      localStorage.setItem(this.routeStartStorageKey, this.routeStartPlaceId);
    } catch {
      // The route still works when browser storage is unavailable.
    }

  }

  useCurrentLocation(): void {
    if(this.isLocating)return;
    this.isLocating = true;
    this.routeMessage = '';
    void currentPosition().then(
      (position) => {
        this.currentLocation = {
          name: 'My current location',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        };
        this.routeStartPlaceId = 'CURRENT_LOCATION';
        this.isLocating = false;
        try {
          localStorage.setItem(this.routeStartStorageKey, this.routeStartPlaceId);
        } catch {
          // Ignore storage restrictions.
        }
      },
      (error) => {
        this.isLocating = false;
        this.routeMessageIsError = true;
        this.routeMessage = error instanceof Error ? error.message : 'Location is unavailable. Select your saved hotel or stay instead.';
      }
    );
  }

  openMapPicker(): void {
    this.showMapPicker = true;
    this.pendingMapLocation = this.mapSelectedLocation
      ? { latitude: this.mapSelectedLocation.latitude, longitude: this.mapSelectedLocation.longitude }
      : null;
    window.setTimeout(() => this.initializeRoutePickerMap());
  }

  closeMapPicker(): void {
    this.showMapPicker = false;
    this.routePickerMap?.remove();
    this.routePickerMap = undefined;
    this.routePickerMarker = undefined;
  }

  confirmMapLocation(): void {
    if (!this.pendingMapLocation) return;
    this.mapSelectedLocation = {
      name: 'Selected stay location',
      ...this.pendingMapLocation
    };
    this.routeStartPlaceId = 'MAP_LOCATION';
    try {
      localStorage.setItem(this.routeStartStorageKey, this.routeStartPlaceId);
      localStorage.setItem(`${this.routeStartStorageKey}:map`, JSON.stringify(this.mapSelectedLocation));
    } catch {
      // The selected point still works for the current session.
    }
    this.closeMapPicker();
    this.routeMessage = 'Map location selected as the stay. Every day will start and return here.';
    this.routeMessageIsError = false;
  }

  private initializeRoutePickerMap(): void {
    const element = this.routeMapPickerElement?.nativeElement;
    if (!element || !this.showMapPicker) return;

    this.routePickerMap?.remove();
    const initial = this.pendingMapLocation ?? this.routeStart ?? this.mappedPlaces[0] ?? {
      latitude: 20.5937,
      longitude: 78.9629
    };
    const initialLatitude = Number(initial.latitude);
    const initialLongitude = Number(initial.longitude);
    const zoom = this.pendingMapLocation || this.routeStart || this.mappedPlaces.length ? 13 : 5;
    this.routePickerMap = L.map(element).setView([initialLatitude, initialLongitude], zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(this.routePickerMap);

    if (this.pendingMapLocation) this.placeRoutePickerMarker(this.pendingMapLocation);
    this.routePickerMap.on('click', (event: L.LeafletMouseEvent) => {
      this.pendingMapLocation = {
        latitude: event.latlng.lat,
        longitude: event.latlng.lng
      };
      this.placeRoutePickerMarker(this.pendingMapLocation);
    });
    window.setTimeout(() => this.routePickerMap?.invalidateSize(), 50);
  }

  private placeRoutePickerMarker(point: RouteCoordinate): void {
    if (!this.routePickerMap) return;
    const icon = L.divIcon({
      className: 'route-picker-pin',
      html: '<span>●</span>',
      iconSize: [34, 34],
      iconAnchor: [17, 32]
    });
    if (this.routePickerMarker) {
      this.routePickerMarker.setLatLng([point.latitude, point.longitude]);
    } else {
      this.routePickerMarker = L.marker([point.latitude, point.longitude], { icon }).addTo(this.routePickerMap);
    }
  }

  optimizeAllDayRoutes(): void {
    if (!this.canEdit || this.isOptimizing) return;
    const start = this.routeStart;
    if (!start) {
      this.routeMessage = 'Select your staying location before optimizing the route.';
      this.routeMessageIsError = true;
      return;
    }

    const orders = (this.itinerary?.days ?? []).flatMap((day) =>
      this.optimizedItemsForDay(day, start).map((item, index) => ({
        itemId: item.id,
        displayOrder: index + 1
      }))
    );

    if (!orders.length) return;

    this.isOptimizing = true;
    this.routeMessage = '';
    this.routeMessageIsError = false;
    this.itineraryService.reorder(this.tripId, { items: orders }).subscribe({
      next: (itinerary) => {
        this.itinerary = itinerary;
        this.isOptimizing = false;
        this.routeMessage = 'Routes optimized successfully. Every day now starts from the selected stay and visits the nearest next place.';
        this.itineraryChanged.emit();
      },
      error: (err) => {
        this.isOptimizing = false;
        this.routeMessageIsError = true;
        this.routeMessage = err?.error?.message || 'Unable to optimize the routes.';
      }
    });
  }

  navigateToGoogleMaps(url: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!url.startsWith('https://www.google.com/maps/')) {
      this.routeMessageIsError = true;
      this.routeMessage = 'Unable to open Google Maps because the generated route link is invalid.';
      return;
    }
    window.location.href = url;
  }

  formatTravelTime(totalMinutes: number): string {
    const minutes = Math.max(0, Math.round(totalMinutes));
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    if (!hours) return `${remainder} min`;
    if (!remainder) return `${hours} hr`;
    return `${hours} hr ${remainder} min`;
  }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(value ?? 0);
  }

  formatDate(value: string): string {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  formatTime(value?: string): string {
    if (!value) return 'Time not set';
    const [hours, minutes] = value.split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatCategory(value: string | null | undefined): string {
    return (value || 'Place').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }

  private to24HourTime(
    hourValue: string | number | null | undefined,
    minuteValue: string | null | undefined,
    periodValue: string | null | undefined
  ): string | undefined {
    if (hourValue === null || hourValue === undefined || hourValue === '') {
      return undefined;
    }

    let hour = Number(hourValue);
    const minute = Number(minuteValue ?? '00');
    const period = periodValue === 'PM' ? 'PM' : 'AM';

    if (!Number.isInteger(hour) || hour < 1 || hour > 12) {
      return undefined;
    }

    if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
      return undefined;
    }

    if (period === 'AM') {
      hour = hour === 12 ? 0 : hour;
    } else {
      hour = hour === 12 ? 12 : hour + 12;
    }

    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  private to12HourParts(value?: string): {
    hour: string;
    minute: string;
    period: 'AM' | 'PM';
  } {
    if (!value) {
      return { hour: '', minute: '00', period: 'AM' };
    }

    const [hourValue, minuteValue] = value.split(':').map(Number);
    if (!Number.isFinite(hourValue) || !Number.isFinite(minuteValue)) {
      return { hour: '', minute: '00', period: 'AM' };
    }

    const period: 'AM' | 'PM' = hourValue >= 12 ? 'PM' : 'AM';
    const hour = hourValue % 12 || 12;

    return {
      hour: String(hour),
      minute: String(minuteValue).padStart(2, '0'),
      period
    };
  }

  private timeToMinutes(value: string): number {
    const [hour, minute] = value.split(':').map(Number);
    return hour * 60 + minute;
  }

  private dateForDay(dayNumber: number): string {
    const start = new Date(`${this.trip.startDate}T00:00:00`);
    start.setDate(start.getDate() + Math.max(0, dayNumber - 1));
    return this.toDateInput(start);
  }

  private toDateInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private nextDisplayOrder(dayId: number): number {
    const day = this.itinerary?.days?.find((entry) => entry.id === dayId);
    const items = day?.items ?? [];
    if (!items.length) return 1;
    return Math.max(...items.map((item) => item.displayOrder ?? 0)) + 1;
  }

  private get routeStartStorageKey(): string {
    return `tripmate-route-start-${this.tripId}`;
  }

  private restoreRouteStart(): void {
    let stored = '';
    try {
      stored = localStorage.getItem(this.routeStartStorageKey) || '';
      const savedMap = localStorage.getItem(`${this.routeStartStorageKey}:map`);
      if (savedMap) {
        const point = JSON.parse(savedMap) as RouteCoordinate & { name?: string };
        if (Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && Math.abs(point.latitude)<=90 && Math.abs(point.longitude)<=180) {
          this.mapSelectedLocation = {
            name: point.name || 'Selected stay location',
            latitude: point.latitude,
            longitude: point.longitude
          };
        }
      }
    } catch {
      stored = '';
      this.mapSelectedLocation = null;
    }

    if (stored === 'MAP_LOCATION' && this.mapSelectedLocation) {
      this.routeStartPlaceId = stored;
      return;
    }

    if (stored && stored !== 'CURRENT_LOCATION' && this.mappedPlaces.some((place) => String(place.id) === stored)) {
      this.routeStartPlaceId = stored;
      return;
    }

    const stay = this.mappedPlaces.find((place) => place.category === 'HOTEL');
    this.routeStartPlaceId = stay ? String(stay.id) : '';
  }

  private hasCoordinates(place: Place): boolean {
    const latitude = Number(place.latitude);
    const longitude = Number(place.longitude);
    return place.latitude!=null && place.longitude!=null && Number.isFinite(latitude) && Number.isFinite(longitude)
      && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
      && (Math.abs(latitude) > 0.0001 || Math.abs(longitude) > 0.0001);
  }

  private placeForItem(item: ItineraryItem): Place | undefined {
    if (!item.placeId) return undefined;
    return this.mappedPlaces.find((place) => place.id === item.placeId);
  }

  private stopForItem(item: ItineraryItem): RouteStop | null {
    const place = this.placeForItem(item);
    if (!place) return null;
    return {
      id: `item-${item.id}`,
      name: place.name || item.title,
      imageUrl: this.placeImage(place),
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
      item
    };
  }

  private optimizedItemsForDay(day: ItineraryDay, start: RouteCoordinate): ItineraryItem[] {
    const remaining = this.sortedItems(day)
      .map((item) => ({ item, stop: this.stopForItem(item) }))
      .filter((entry): entry is { item: ItineraryItem; stop: RouteStop } => entry.stop !== null);
    const unmapped = this.sortedItems(day).filter((item) => !this.stopForItem(item));
    const ordered: ItineraryItem[] = [];
    let current = start;

    while (remaining.length) {
      let nearestIndex = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;
      remaining.forEach((entry, index) => {
        const distance = this.haversineKm(current, entry.stop);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });
      const [nearest] = remaining.splice(nearestIndex, 1);
      ordered.push(nearest.item);
      current = nearest.stop;
    }

    return [...ordered, ...unmapped];
  }

  private buildDayRoutePlan(day: ItineraryDay, start: RouteStop): DayRoutePlan {
    const orderedStops = this.optimizedItemsForDay(day, start)
      .map((item) => this.stopForItem(item))
      .filter((stop): stop is RouteStop => stop !== null)
      .filter(stop=>`place-${stop.item?.placeId}`!==start.id);
    const stops = orderedStops.length ? [start, ...orderedStops, { ...start, id: `${start.id}-return` }] : [start];
    const legs: RouteLeg[] = [];

    for (let index = 1; index < stops.length; index++) {
      const directDistance = this.haversineKm(stops[index - 1], stops[index]);
      const distanceKm = Math.round(directDistance * 10) / 10;
      legs.push({
        from: stops[index - 1],
        to: stops[index],
        distanceKm
      });
    }

    return {
      day,
      stops,
      visitStops: orderedStops,
      legs,
      totalDistanceKm: legs.reduce((total, leg) => total + leg.distanceKm, 0),
      googleMapsUrl: this.googleMapsDayUrl(start, orderedStops),
      unmappedItems: this.sortedItems(day).filter(item=>!this.stopForItem(item))
    };
  }

  legMapsUrl(leg:RouteLeg):string {
    const params=new URLSearchParams({api:'1',origin:`${leg.from.latitude},${leg.from.longitude}`,destination:`${leg.to.latitude},${leg.to.longitude}`,travelmode:'driving'});
    return `https://www.google.com/maps/dir/?${params}`;
  }

  private googleMapsDayUrl(start: RouteStop, visitStops: RouteStop[]): string {
    if (!visitStops.length) return '';
    const coordinate = (stop: RouteCoordinate) => `${stop.latitude},${stop.longitude}`;
    const params = new URLSearchParams({
      api: '1',
      origin: coordinate(start),
      destination: coordinate(start),
      travelmode: 'driving'
    });
    params.set('waypoints', visitStops.map(coordinate).join('|'));
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  private placeImage(place: Place): string | undefined {
    const marker = 'TripMateImage=';
    const notes = place.notes || '';
    const start = notes.indexOf(marker);
    if (start < 0) return undefined;
    const value = notes.slice(start + marker.length).split(' · ')[0].trim();
    return /^https:\/\//i.test(value) ? value : undefined;
  }

  hideBrokenRouteImage(event: Event): void {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  private haversineKm(from: RouteCoordinate, to: RouteCoordinate): number {
    const earthRadiusKm = 6371;
    const toRadians = (value: number) => value * Math.PI / 180;
    const latitudeDelta = toRadians(to.latitude - from.latitude);
    const longitudeDelta = toRadians(to.longitude - from.longitude);
    const fromLatitude = toRadians(from.latitude);
    const toLatitude = toRadians(to.latitude);
    const calculation = Math.sin(latitudeDelta / 2) ** 2
      + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
    return earthRadiusKm * 2 * Math.atan2(Math.sqrt(calculation), Math.sqrt(Math.max(0,1 - calculation)));
  }

  private reloadAfterChange(): void {
    this.itineraryService.getItinerary(this.tripId).subscribe({
      next: (itinerary) => {
        this.itinerary = itinerary;
        this.itineraryChanged.emit();
      },
      error: () => {
        this.loadAll();
        this.itineraryChanged.emit();
      }
    });
  }
}
