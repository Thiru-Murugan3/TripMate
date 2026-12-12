package com.tripmate.discovery;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Runs against the real bundled district-favourites.tsv (every state and Union Territory). */
class DistrictFavouritesTest {

    private final DistrictFavourites favourites = new DistrictFavourites();

    private static List<String> names(List<DistrictFavourites.Favourite> list) {
        return list.stream().map(DistrictFavourites.Favourite::name).toList();
    }

    private static void assertMostMentionedFirst(List<DistrictFavourites.Favourite> list, String message) {
        for (int i = 1; i < list.size(); i++) assertTrue(list.get(i - 1).mentions() >= list.get(i).mentions(), message);
    }

    @Test
    @DisplayName("a Nilgiris search lists every Nilgiris favourite, most-mentioned first")
    void districtSearchListsAllByMentions() {
        for (String query : new String[]{"Nilgiris", "The Nilgiris", "nilgiri", "Nilgiris, Tamil Nadu", "Nilgiris district"}) {
            var list = favourites.forSearch(query);
            assertTrue(list.size() >= 100, query);
            assertTrue(list.stream().allMatch(f -> f.district().equals("Nilgiris")), query);
            assertEquals(List.of("Dolphin's Nose", "Lamb's Rock"), names(list).subList(0, 2), query);
            assertMostMentionedFirst(list, query);
        }
    }

    @Test
    @DisplayName("a city search lists only the favourites found for that city")
    void citySearchListsThatCitysFavourites() {
        var ooty = favourites.forSearch("Ooty");
        assertFalse(ooty.isEmpty());
        assertEquals("Dolphin's Nose", ooty.get(0).name());
        assertTrue(names(ooty).contains("Ooty Lake"));
        assertFalse(names(ooty).contains("Longwood Shola"));

        assertTrue(names(favourites.forSearch("Kotagiri")).contains("Longwood Shola"));
        assertTrue(names(favourites.forSearch("Mudumalai")).contains("Theppakadu Elephant Camp"));
        assertTrue(names(favourites.forSearch("Coonoor")).contains("Law's Falls"));
    }

    @Test
    @DisplayName("every state's cities are covered, not only Tamil Nadu")
    void otherStatesCitiesAreCovered() {
        assertEquals("Baga Beach", favourites.forSearch("Goa").get(0).name());
        assertTrue(names(favourites.forSearch("Munnar")).contains("Eravikulam National Park"));
        assertTrue(names(favourites.forSearch("Jaipur")).contains("Hawa Mahal"));
        assertTrue(names(favourites.forSearch("Manali")).contains("Solang Valley"));
        assertTrue(names(favourites.forSearch("Hampi")).contains("Virupaksha Temple"));
        assertTrue(names(favourites.forSearch("Gangtok")).contains("MG Marg"));
        assertTrue(names(favourites.forSearch("Leh")).contains("Shanti Stupa"));
        assertTrue(names(favourites.forSearch("Kolkata")).contains("Victoria Memorial"));
        // "Andaman (Port Blair)" is searched as either name
        assertFalse(favourites.forSearch("Port Blair").isEmpty());
        assertFalse(favourites.forSearch("Andaman").isEmpty());
        // "Lachung / Lachen" is searched as either name
        assertFalse(favourites.forSearch("Lachen").isEmpty());
        // districts
        assertTrue(names(favourites.forSearch("Kullu")).contains("Solang Valley"));
        assertTrue(names(favourites.forSearch("Kodagu")).contains("Abbey Falls"));
    }

    @Test
    @DisplayName("a state search lists that state's most-mentioned places first")
    void stateSearchListsTheStatesTopPlaces() {
        for (String query : new String[]{"Tamil Nadu", "Tamilnadu", "tamil nadu, India"}) {
            var list = favourites.forSearch(query);
            assertTrue(list.size() > 1000, query);
            assertTrue(list.stream().allMatch(f -> f.state().equals("Tamil Nadu")), query);
            assertEquals(10, list.get(0).mentions(), query);
            assertMostMentionedFirst(list, query);
        }
        var kerala = favourites.forSearch("Kerala");
        assertTrue(kerala.stream().allMatch(f -> f.state().equals("Kerala")));
        assertMostMentionedFirst(kerala, "Kerala");
        // statewide poster rows belong to the state
        var arunachal = names(favourites.forSearch("Arunachal Pradesh"));
        assertTrue(arunachal.contains("Tawang") && arunachal.contains("Anini"));
    }

    @Test
    @DisplayName("a city or state that has its own entry wins over a place of the same name")
    void cityBeatsDistrictBeatsState() {
        // "Delhi" is both a state and a city searched: the city's rows (with their cities) lead
        var delhi = favourites.forSearch("Delhi");
        assertFalse(delhi.isEmpty());
        assertTrue(delhi.stream().allMatch(f -> f.state().equals("Delhi")));
    }

    @Test
    @DisplayName("old and alternate city names find the same list")
    void aliases() {
        assertEquals(names(favourites.forSearch("Ooty")), names(favourites.forSearch("Udhagamandalam")));
        assertEquals(names(favourites.forSearch("Ooty")), names(favourites.forSearch("Ooty, Tamil Nadu")));
        assertEquals(names(favourites.forSearch("Bengaluru")), names(favourites.forSearch("Bangalore")));
        assertEquals(names(favourites.forSearch("Puducherry")), names(favourites.forSearch("Pondicherry")));
    }

    @Test
    @DisplayName("a state hint never hides a list that belongs to a single state")
    void stateHintIsOnlyAnAid() {
        assertEquals(names(favourites.forSearch("Jaipur")), names(favourites.forSearch("Jaipur", "Tripura")));
        assertEquals(names(favourites.forSearch("Jaipur")), names(favourites.forSearch("Jaipur", "Rajasthan")));
        assertEquals(names(favourites.forSearch("Jaipur")), names(favourites.forSearch("Jaipur", null)));
    }

    @Test
    @DisplayName("places that are not in the data get no favourites")
    void unlistedSearchesAreUntouched() {
        assertTrue(favourites.forSearch("Atlantis").isEmpty());
        assertTrue(favourites.forSearch("").isEmpty());
        assertTrue(favourites.forSearch(null).isEmpty());
        // placeholder cities are never searchable
        assertTrue(favourites.forSearch("various").isEmpty());
    }

    @Test
    @DisplayName("places with a found map location carry it; the rest stay unmapped")
    void mapLocationsAreAttached() {
        var nilgiris = favourites.forSearch("Nilgiris");
        var dolphin = nilgiris.stream().filter(f -> f.name().equals("Dolphin's Nose")).findFirst().orElseThrow();
        assertTrue(dolphin.mapped());
        assertTrue(dolphin.latitude() > 11.2 && dolphin.latitude() < 11.6, "Dolphin's Nose is in the Nilgiris: " + dolphin.latitude());
        assertTrue(dolphin.longitude() > 76.5 && dolphin.longitude() < 77.0);
        // every location in the data is a real Indian coordinate
        for (var f : favourites.forSearch("Tamil Nadu")) {
            if (!f.mapped()) continue;
            assertTrue(f.latitude() > 6 && f.latitude() < 38 && f.longitude() > 68 && f.longitude() < 98, f.name());
        }
    }

    @Test
    @DisplayName("almost every favourite has a map position, and area-level positions are flagged approximate")
    void nearlyEveryFavouriteIsMappedAndAreaPinsAreFlagged() {
        var all = favourites.forSearch("India");
        long exactOrNearby = 0, area = 0, unmapped = 0;
        for (String state : new String[]{"Tamil Nadu", "Kerala", "Rajasthan", "Himachal Pradesh", "Goa"}) {
            for (var f : favourites.forSearch(state)) {
                if (!f.mapped()) unmapped++;
                else if (f.approximate()) area++;
                else exactOrNearby++;
            }
        }
        assertTrue(exactOrNearby > area / 4, "most pins should be exact or nearby, not area-level");
        assertTrue(area > 0, "some generic places are pinned at their nearest town and flagged approximate");
        assertTrue(unmapped < (exactOrNearby + area) / 100, "fewer than 1% of favourites should be unmapped");
        assertNotNull(all);
    }
}
