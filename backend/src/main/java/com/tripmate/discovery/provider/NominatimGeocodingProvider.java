package com.tripmate.discovery.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.tripmate.discovery.DiscoverySuggestion;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.math.BigDecimal;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Component
@Order(10)
public class NominatimGeocodingProvider implements GeocodingProvider {
    private final RestClient client;
    private final String baseUrl;
    private long nextPublicRequestNanos;

    public NominatimGeocodingProvider(
            ProviderHttpClientFactory factory,
            @Value("${discovery.nominatim-url:https://nominatim.openstreetmap.org}") String baseUrl
    ) {
        this.client = factory.create(15000);
        this.baseUrl = baseUrl.replaceAll("/$", "");
    }

    @Override public String name() { return "Nominatim"; }

    @Override
    public Optional<GeocodedDestination> geocode(String query) {
        return search(query, 8).stream().findFirst();
    }

    @Override
    public List<DiscoverySuggestion> suggest(String query, int limit) {
        // Public Nominatim forbids autocomplete; the existing Photon provider supplies suggestions.
        if ("nominatim.openstreetmap.org".equalsIgnoreCase(URI.create(baseUrl).getHost())) return List.of();
        return search(query, limit).stream().map(result -> new DiscoverySuggestion(
                result.displayName(), result.city(), result.district(), result.state(),
                result.latitude(), result.longitude(), name()
        )).toList();
    }

    @Override
    public Optional<GeocodedDestination> reverse(BigDecimal latitude, BigDecimal longitude) {
        URI uri = UriComponentsBuilder.fromUri(ProviderUrlSupport.uri(baseUrl, "/reverse"))
                .queryParam("lat", latitude).queryParam("lon", longitude).queryParam("format", "jsonv2")
                .queryParam("addressdetails", 1).build().encode().toUri();
        reservePublicRequest();
        JsonNode node = client.get().uri(uri).retrieve().body(JsonNode.class);
        if (node == null || node.path("error").isTextual()) return Optional.empty();
        JsonNode address = node.path("address");
        if (!"in".equalsIgnoreCase(address.path("country_code").asText())) return Optional.empty();
        return Optional.of(new GeocodedDestination(latitude, longitude, node.path("display_name").asText("Current location"),
                first(address, "city", "town", "village", "municipality"),
                first(address, "state_district", "county", "district"), address.path("state").asText(null), "IN", name()));
    }

    private List<GeocodedDestination> search(String query, int limit) {
        URI uri = UriComponentsBuilder.fromUri(ProviderUrlSupport.uri(baseUrl, "/search"))
                .queryParam("q", query + ", India").queryParam("format", "jsonv2")
                .queryParam("countrycodes", "in").queryParam("limit", Math.max(1, Math.min(limit, 8)))
                .queryParam("addressdetails", 1).build().encode().toUri();
        reservePublicRequest();
        JsonNode response = client.get()
                .uri(uri)
                .retrieve().body(JsonNode.class);
        if (response == null || !response.isArray()) return List.of();
        List<GeocodedDestination> results = new ArrayList<>();
        for (JsonNode node : cityBeforeSameNamedBoundary(response)) {
            BigDecimal lat = decimal(node.path("lat").asText(null));
            BigDecimal lon = decimal(node.path("lon").asText(null));
            if (!isDestinationArea(node.path("category").asText(node.path("class").asText()))) continue;
            JsonNode address = node.path("address");
            if (lat == null || lon == null || !"in".equalsIgnoreCase(address.path("country_code").asText("in"))) continue;
            results.add(new GeocodedDestination(lat, lon, node.path("display_name").asText(query),
                    first(address, "city", "town", "village", "municipality"),
                    first(address, "state_district", "county", "district"), address.path("state").asText(null),
                    "IN", name()));
        }
        return List.copyOf(results);
    }

    /**
     * A whole region can share a city's name (the "Puducherry" Union Territory is centred in Karaikal, 113 km from the city).
     * When a city, town or village has exactly the name of an earlier boundary result, the city is listed first.
     */
    private static List<JsonNode> cityBeforeSameNamedBoundary(JsonNode response) {
        List<JsonNode> nodes = new ArrayList<>();
        response.forEach(nodes::add);
        for (int i = 0; i < nodes.size(); i++) {
            JsonNode boundary = nodes.get(i);
            if (!"boundary".equals(boundary.path("category").asText(boundary.path("class").asText()))) break;
            String name = boundary.path("name").asText("");
            if (name.isBlank()) break;
            for (int j = i + 1; j < nodes.size(); j++) {
                JsonNode other = nodes.get(j);
                String kind = other.path("type").asText("");
                if ("place".equals(other.path("category").asText(other.path("class").asText())) && name.equalsIgnoreCase(other.path("name").asText(""))
                        && (kind.equals("city") || kind.equals("town") || kind.equals("village"))) {
                    nodes.remove(j);
                    nodes.add(0, other);
                    return nodes;
                }
            }
            break;
        }
        return nodes;
    }

    // Single-instance aggregate limit. A busy public endpoint falls back through the existing geocoder chain.
    private synchronized void reservePublicRequest() {
        if (!"nominatim.openstreetmap.org".equalsIgnoreCase(URI.create(baseUrl).getHost())) return;
        long now = System.nanoTime();
        if (nextPublicRequestNanos != 0 && now - nextPublicRequestNanos < 0)
            throw new org.springframework.web.client.RestClientException("Public destination geocoder is rate limited");
        nextPublicRequestNanos = now + 1_000_000_000L;
    }
    private boolean isDestinationArea(String key) {
        return key.matches("place|boundary|natural|landuse");
    }
    private String first(JsonNode node, String... names) {
        for (String name : names) if (!node.path(name).asText("").isBlank()) return node.path(name).asText();
        return null;
    }

    private BigDecimal decimal(String value) {
        try { return value == null ? null : new BigDecimal(value); } catch (NumberFormatException ex) { return null; }
    }
}
