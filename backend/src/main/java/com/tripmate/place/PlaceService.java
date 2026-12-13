package com.tripmate.place;

import com.tripmate.member.MemberStatus;
import com.tripmate.member.TripMemberRepository;
import com.tripmate.member.TripRole;
import com.tripmate.trip.Trip;
import com.tripmate.trip.TripRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;

@Service
@RequiredArgsConstructor
public class PlaceService {

    private final PlaceRepository placeRepository;
    private final TripRepository tripRepository;
    private final TripMemberRepository tripMemberRepository;
    private final PlaceLocationService placeLocationService;

    @Transactional(readOnly = true)
    public List<PlaceResponse> getPlaces(Long tripId, Long userId) {

        Trip trip = findTripOrThrow(tripId);
        verifyCanView(trip, userId);

        return placeRepository.findByTripIdOrderByIdAsc(tripId)
                .stream()
                .map(PlaceResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public PlaceResponse getPlaceById(Long tripId, Long placeId, Long userId) {

        Trip trip = findTripOrThrow(tripId);
        verifyCanView(trip, userId);

        Place place = placeRepository.findByIdAndTripId(placeId, tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Place not found"));

        return PlaceResponse.from(place);
    }

    @Transactional
    public PlaceResponse createPlace(Long tripId, Long userId, CreatePlaceRequest request) {

        Trip trip = findTripOrThrow(tripId);
        verifyCanEdit(trip, userId);

        BigDecimal latitude = request.latitude(), longitude = request.longitude();
        boolean approximate = false;
        if (latitude == null || longitude == null) {
            // No coordinates sent: look the place up (its exact spot, else its area's centre) so the route map can include it.
            var found = placeLocationService.locateOrApproximate(request.name(), request.locationHint(), trip.getDestination());
            latitude = found.map(PlaceLocationService.Location::latitude).orElse(null);
            longitude = found.map(PlaceLocationService.Location::longitude).orElse(null);
            approximate = found.map(PlaceLocationService.Location::approximate).orElse(false);
        }

        Place place = Place.builder()
                .trip(trip)
                .name(request.name().trim())
                .category(request.category())
                .latitude(latitude)
                .longitude(longitude)
                .locationApproximate(approximate)
                .estimatedCost(request.estimatedCost() != null ? request.estimatedCost() : BigDecimal.ZERO)
                .notes(request.notes())
                .build();

        Place saved = placeRepository.save(place);
        return PlaceResponse.from(saved);
    }

    @Transactional
    public PlaceResponse updatePlace(Long tripId, Long placeId, Long userId, UpdatePlaceRequest request) {

        Trip trip = findTripOrThrow(tripId);
        verifyCanEdit(trip, userId);

        Place place = placeRepository.findByIdAndTripId(placeId, tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Place not found"));

        BigDecimal latitude = request.latitude(), longitude = request.longitude();
        boolean lookUp = (latitude == null || longitude == null)
                && request.locationHint() != null && !request.locationHint().isBlank();
        boolean approximate;
        if (lookUp) {
            var found = placeLocationService.locateOrApproximate(request.name(), request.locationHint(), trip.getDestination());
            latitude = found.map(PlaceLocationService.Location::latitude).orElse(null);
            longitude = found.map(PlaceLocationService.Location::longitude).orElse(null);
            approximate = found.map(PlaceLocationService.Location::approximate).orElse(false);
        } else {
            // Sent coordinates that are the ones already saved (e.g. only the notes were edited) keep their flag; a new position is exact.
            boolean unchanged = latitude != null && longitude != null && place.getLatitude() != null && place.getLongitude() != null
                    && latitude.compareTo(place.getLatitude()) == 0 && longitude.compareTo(place.getLongitude()) == 0;
            approximate = unchanged && place.isLocationApproximate();
        }

        place.setName(request.name().trim());
        place.setCategory(request.category());
        place.setLatitude(latitude);
        place.setLongitude(longitude);
        place.setLocationApproximate(approximate);
        place.setEstimatedCost(request.estimatedCost() != null ? request.estimatedCost() : BigDecimal.ZERO);
        place.setNotes(request.notes());

        Place updated = placeRepository.save(place);
        return PlaceResponse.from(updated);
    }

    /** Each call looks up at most this many places, so a trip with many unmapped places cannot hold a request open for long. */
    static final int AUTO_LOCATE_BATCH = 6;

    /**
     * Finds a position for the trip's saved places that have none, so the user never has to place them by hand.
     * Places no source can locate stay unmapped (nothing is guessed). Returns all of the trip's places.
     *
     * @param onlyIds the places to try this time (so a caller can work through the list in batches and never
     *                retry ones that already failed); null means every unmapped place, up to the batch size
     */
    @Transactional
    public List<PlaceResponse> autoLocatePlaces(Long tripId, Long userId, List<Long> onlyIds) {

        Trip trip = findTripOrThrow(tripId);
        verifyCanEdit(trip, userId);

        List<Place> places = placeRepository.findByTripIdOrderByIdAsc(tripId);
        int looked = 0;
        for (Place place : places) {
            if (place.getLatitude() != null && place.getLongitude() != null) continue;
            if (onlyIds != null && !onlyIds.contains(place.getId())) continue;
            if (looked++ >= AUTO_LOCATE_BATCH) break;
            placeLocationService.locateOrApproximate(place.getName(), trip.getDestination()).ifPresent(found -> {
                place.setLatitude(found.latitude());
                place.setLongitude(found.longitude());
                place.setLocationApproximate(found.approximate());
                placeRepository.save(place);
            });
        }
        return places.stream().map(PlaceResponse::from).toList();
    }

    @Transactional
    public void deletePlace(Long tripId, Long placeId, Long userId) {

        Trip trip = findTripOrThrow(tripId);
        verifyCanEdit(trip, userId);

        Place place = placeRepository.findByIdAndTripId(placeId, tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Place not found"));

        placeRepository.delete(place);
    }

    private Trip findTripOrThrow(Long tripId) {
        return tripRepository.findById(tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Trip not found"));
    }

    private void verifyCanView(Trip trip, Long userId) {
        if (trip.getOwner().getId().equals(userId)) {
            return;
        }
        boolean isMember = tripMemberRepository.existsByTripIdAndUserIdAndMemberStatus(
                trip.getId(), userId, MemberStatus.ACTIVE);
        if (!isMember) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "You do not have access to this trip");
        }
    }

    private void verifyCanEdit(Trip trip, Long userId) {
        if (trip.getOwner().getId().equals(userId)) {
            return;
        }
        var memberOpt = tripMemberRepository.findByTripIdAndUserIdAndMemberStatus(
                trip.getId(), userId, MemberStatus.ACTIVE);

        if (memberOpt.isEmpty() || !memberOpt.get().getRole().canPlan()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "You do not have permission to edit places for this trip");
        }
    }
}
