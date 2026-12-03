import {AfterViewInit,Component,ElementRef,EventEmitter,Input,OnDestroy,Output,ViewChild} from '@angular/core';
import {CommonModule} from '@angular/common';
import * as L from 'leaflet';

export interface PickedLocation {latitude:number;longitude:number;}

/** Full-screen map where the traveller taps the real spot of a place whose location no source could find. */
@Component({selector:'app-place-location-picker',standalone:true,imports:[CommonModule],template:`
 <div class="picker" role="dialog" aria-modal="true" [attr.aria-label]="'Set the location of '+placeName">
  <div class="bar"><strong>Set location: {{ placeName }}</strong><span>{{ picked ? 'Drag the pin to adjust, then save.' : 'Tap the map where this place is.' }}</span></div>
  <div #canvas class="canvas" tabindex="0"></div>
  <div class="actions">
   <button type="button" class="btn secondary" (click)="cancelled.emit()">Cancel</button>
   <button type="button" class="btn primary" [disabled]="!picked" (click)="save()">Save location</button>
  </div>
 </div>
`,styles:[`
 .picker{position:fixed;inset:0;z-index:6000;display:flex;flex-direction:column;background:#fff;padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0)}
 .bar{display:grid;gap:2px;padding:12px 16px;border-bottom:1px solid #e2e8f0;color:#0b3c49}
 .bar span{font-size:12px;color:#64748b}
 .canvas{flex:1;min-height:0;background:#e9f0e7}
 .actions{display:flex;gap:10px;justify-content:flex-end;padding:12px 16px;border-top:1px solid #e2e8f0}
 .actions .btn{min-height:44px;padding:0 18px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;font-weight:700;cursor:pointer}
 .actions .btn.primary{background:#0f766e;border-color:#0f766e;color:#fff}
 .actions .btn:disabled{opacity:.5;cursor:not-allowed}
`]})
export class PlaceLocationPickerComponent implements AfterViewInit,OnDestroy {
 @Input() placeName='this place';
 /** Where to open the map: usually the trip's other stops. */
 @Input() centre:PickedLocation|null=null;
 @Output() located=new EventEmitter<PickedLocation>();
 @Output() cancelled=new EventEmitter<void>();
 @ViewChild('canvas',{static:true}) canvas!:ElementRef<HTMLDivElement>;
 picked:PickedLocation|null=null;
 private map?:L.Map;private marker?:L.Marker;
 private readonly onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')this.cancelled.emit();};
 ngAfterViewInit():void{
  document.addEventListener('keydown',this.onKey);
  const start:[number,number]=this.centre?[this.centre.latitude,this.centre.longitude]:[20.5937,78.9629];
  this.map=L.map(this.canvas.nativeElement).setView(start,this.centre?12:5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(this.map);
  this.map.on('click',(e:L.LeafletMouseEvent)=>this.place(e.latlng));
  setTimeout(()=>this.map?.invalidateSize());
 }
 private place(at:L.LatLng):void{
  this.picked={latitude:+at.lat.toFixed(6),longitude:+at.lng.toFixed(6)};
  if(!this.marker){
   this.marker=L.marker(at,{draggable:true}).addTo(this.map!);
   this.marker.on('dragend',()=>{const p=this.marker!.getLatLng();this.picked={latitude:+p.lat.toFixed(6),longitude:+p.lng.toFixed(6)};});
  }else this.marker.setLatLng(at);
 }
 save():void{if(this.picked)this.located.emit(this.picked);}
 ngOnDestroy():void{document.removeEventListener('keydown',this.onKey);this.map?.remove();}
}
