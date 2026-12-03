import {AfterViewInit,Component,ElementRef,Input,NgZone,OnChanges,OnDestroy,ViewChild,inject} from '@angular/core';
import {CommonModule} from '@angular/common';
import * as L from 'leaflet';

export interface MapPlace {externalId:string;name:string;latitude:number;longitude:number;}

/** Pins every place that has a map location, fitted to the results. Map data © OpenStreetMap contributors. */
@Component({selector:'app-places-map',standalone:true,imports:[CommonModule],template:`
 <section *ngIf="pinned.length" class="places-map" aria-label="Places on the map">
  <p class="count">{{ pinned.length }} of {{ places.length }} places on the map</p>
  <div #canvas class="canvas" role="region" aria-label="Map of places" tabindex="0"></div>
 </section>
`,styles:[`
 :host{display:block;min-width:0}
 .places-map{margin:12px 0}
 .count{margin:0 0 6px;font-size:12px;color:#64748b}
 .canvas{height:360px;width:100%;border-radius:12px;background:#e9f0e7;isolation:isolate}
 @media(max-width:560px){.canvas{height:300px}}
`]})
export class PlacesMapComponent implements AfterViewInit,OnChanges,OnDestroy {
 @Input() places:MapPlace[]=[];
 @ViewChild('canvas') canvas?:ElementRef<HTMLDivElement>;
 private readonly zone=inject(NgZone);
 private map?:L.Map;private layer?:L.LayerGroup;private mapEl?:HTMLElement;private ready=false;

 get pinned():MapPlace[]{
  return (this.places??[]).filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180&&!(p.latitude===0&&p.longitude===0));
 }
 ngAfterViewInit():void{this.ready=true;this.zone.runOutsideAngular(()=>setTimeout(()=>this.render()));}
 ngOnChanges():void{if(this.ready)this.zone.runOutsideAngular(()=>setTimeout(()=>this.render()));}

 private render():void{
  const el=this.canvas?.nativeElement;
  const pts=this.pinned;
  if(!el||!pts.length){this.dispose();return;}
  if(this.map&&this.mapEl!==el)this.dispose();
  if(!this.map){
   this.map=L.map(el,{scrollWheelZoom:false});this.mapEl=el;
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(this.map);
   this.layer=L.layerGroup().addTo(this.map);
  }
  this.map.invalidateSize({pan:false});
  this.layer!.clearLayers();
  const bounds=L.latLngBounds([]);
  for(const p of pts){
   const at=L.latLng(p.latitude,p.longitude);bounds.extend(at);
   L.circleMarker(at,{radius:8,color:'#fff',weight:2,fillColor:'#0f766e',fillOpacity:.95}).bindTooltip(p.name).addTo(this.layer!);
  }
  this.map.fitBounds(bounds,{padding:[30,30],maxZoom:13,animate:false});
 }
 private dispose():void{this.map?.remove();this.map=undefined;this.layer=undefined;this.mapEl=undefined;}
 ngOnDestroy():void{this.dispose();}
}
