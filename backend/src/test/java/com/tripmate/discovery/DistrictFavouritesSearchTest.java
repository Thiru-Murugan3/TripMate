package com.tripmate.discovery;

import com.tripmate.discovery.curated.CuratedDiscoveryMapper;
import com.tripmate.discovery.curated.CuratedDiscoveryRepository;
import com.tripmate.discovery.provider.*;
import com.tripmate.place.PlaceCategory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A Nilgiris or Ooty search lists the travellers' favourites first, through the real search ranking and bundled data. */
class DistrictFavouritesSearchTest {
    private DestinationGeocodingService geocoding;
    private DiscoveryProvider provider;
    private DestinationDiscoveryService service;

    @BeforeEach
    void setUp() {
        geocoding = mock(DestinationGeocodingService.class);
        provider = mock(DiscoveryProvider.class);
        when(provider.name()).thenReturn("Primary");
        service = new DestinationDiscoveryService(geocoding, List.of(provider),
                mock(CuratedDiscoveryRepository.class), mock(CuratedDiscoveryMapper.class), 6, 60, 500);
        service.setCatalogue(new RecommendedPlacesCatalogue());
        service.setFavourites(new DistrictFavourites());
    }

    private void geocodesTo(String lat, String lon, String display, String city) {
        when(geocoding.geocode(anyString())).thenReturn(new GeocodedDestination(
                new BigDecimal(lat), new BigDecimal(lon), display, city, "Nilgiris", "Tamil Nadu", "IN", "Nominatim"));
    }

    private DiscoveredPlace found(String name, DiscoveryCategory category, int popularity) {
        return new DiscoveredPlace("test:" + name.toLowerCase().replace(' ', '-'), name, category,
                new BigDecimal("11.4"), new BigDecimal("76.7"), 1.0, popularity, "Source-backed listing", null, null,
                "https://example.test/" + name.replace(' ', '-'), PlaceCategory.ATTRACTION, null, null);
    }

    /** Every result, page by page, in the order the app shows them (100 a page). */
    private List<String> allPages(String destination) {
        var names = new java.util.ArrayList<String>();
        for (int page = 0; page < 10; page++) {
            var filters = new DiscoverySearchFilters("ALL", null, null, null, null, null, null, null, null, null, null, null, "RELEVANCE", page, 100);
            var batch = service.search(destination, 25, filters).places().stream().map(DiscoveredPlace::name).toList();
            if (batch.isEmpty()) break;
            names.addAll(batch);
        }
        return names;
    }

    private void providerFinds(DiscoveredPlace... places) {
        when(provider.discover(any())).thenReturn(new DiscoveryProviderResult("Primary", "Primary attribution", List.of(places), List.of()));
    }

    @Test
    @DisplayName("Nilgiris lists the table's places first, most-mentioned first, ahead of a very popular place that is not in it")
    void nilgirisLeadsWithTheTable() {
        geocodesTo("11.4", "76.7", "Nilgiris, Tamil Nadu, India", null);
        providerFinds(found("Some Famous Landmark", DiscoveryCategory.HISTORICAL, 500), found("Doddabetta Peak", DiscoveryCategory.VIEWPOINT, 3));

        var names = allPages("Nilgiris");

        assertEquals("Dolphin's Nose", names.get(0));
        assertEquals("Lamb's Rock", names.get(1));
        assertTrue(names.indexOf("Doddabetta Peak") < 12, "a source-found place in the table keeps its rank: " + names);
        assertEquals(1, names.stream().filter("Doddabetta Peak"::equals).count(), "a source-found place is not listed twice");
        assertTrue(names.indexOf("Wildlife experience (Jeep / Bus Safari)") < names.indexOf("Some Famous Landmark"),
                "every table place, even a 1-mention one, precedes places outside it");
    }

    @Test
    @DisplayName("Ooty lists only the places near Ooty first")
    void ootyLeadsWithItsOwnPlaces() {
        geocodesTo("11.4086", "76.6939", "Ooty, Nilgiris, Tamil Nadu, India", "Ooty");
        providerFinds(found("Some Famous Landmark", DiscoveryCategory.HISTORICAL, 500));

        var names = allPages("Ooty");

        assertEquals("Dolphin's Nose", names.get(0));
        assertTrue(names.indexOf("Ooty Lake") < names.indexOf("Some Famous Landmark"));
        assertTrue(names.indexOf("Toda Village") < names.indexOf("Some Famous Landmark"));
    }

    @Test
    @DisplayName("a search outside the table is ranked as before")
    void otherSearchesAreUntouched() {
        geocodesTo("13.0827", "80.2707", "Atlantis, Nowhere, India", null);
        providerFinds(found("Some Famous Landmark", DiscoveryCategory.HISTORICAL, 500));

        var places = service.search("Atlantis", 25, "ALL").places();

        assertTrue(places.stream().noneMatch(p -> "Suttru traveller favourites".equals(p.sourceName())));
    }

    @Test
    @DisplayName("a state search lists the state's most-mentioned places first, ahead of famous places outside the list")
    void stateSearchLeadsWithTheStatesTopPlaces() {
        geocodesTo("10.5", "76.3", "Kerala, India", null);
        providerFinds(found("Some Famous Landmark", DiscoveryCategory.HISTORICAL, 500));
        var expected = new DistrictFavourites().forSearch("Kerala", null).stream().limit(5).map(DistrictFavourites.Favourite::name).toList();

        var names = service.search("Kerala", 25, new DiscoverySearchFilters("ALL", null, null, null, null, null, null, null, null, null, null, null, "RELEVANCE", 0, 100))
                .places().stream().map(DiscoveredPlace::name).toList();

        assertEquals(expected, names.subList(0, 5));
        assertFalse(names.contains("Some Famous Landmark"), "the first page is all favourites: " + names.size());
    }

    @Test
    @DisplayName("Jaipur lists its traveller favourites first")
    void aCityOutsideTamilNaduWorksToo() {
        geocodesTo("26.9124", "75.7873", "Jaipur, Rajasthan, India", "Jaipur");
        providerFinds(found("Some Famous Landmark", DiscoveryCategory.HISTORICAL, 500));

        var names = allPages("Jaipur");

        assertTrue(names.indexOf("Hawa Mahal") >= 0 && names.indexOf("Hawa Mahal") < 12, names.toString());
        assertTrue(names.indexOf("Hawa Mahal") < names.indexOf("Some Famous Landmark"));
    }

    @Test
    @DisplayName("a same-named place a source found in another town gets the verified location of the listed place")
    void misplacedSourcePlaceIsRelocated() {
        when(geocoding.geocode(anyString())).thenReturn(new GeocodedDestination(new BigDecimal("11.9340"), new BigDecimal("79.8300"),
                "Puducherry, India", "Puducherry", "Puducherry", "Puducherry", "IN", "Nominatim"));
        providerFinds(new DiscoveredPlace("test:french-war-memorial", "French War Memorial", DiscoveryCategory.HISTORICAL,
                new BigDecimal("10.9000"), new BigDecimal("78.8000"), 113.0, 5, "Source-backed listing", null, null,
                "https://example.test/fwm", PlaceCategory.ATTRACTION, null, null));

        var memorial = service.search("Puducherry", 25, "ALL").places().stream()
                .filter(p -> p.name().equals("French War Memorial")).findFirst().orElseThrow();

        assertTrue(memorial.distanceKm() < 5, "distance should be from the real memorial, was " + memorial.distanceKm());
        assertEquals(11.931916, memorial.latitude().doubleValue(), 1e-6);
    }
}
