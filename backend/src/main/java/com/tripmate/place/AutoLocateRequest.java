package com.tripmate.place;

import java.util.List;

/** Which of the trip's places to look up this time (at most {@link PlaceService#AUTO_LOCATE_BATCH} are used). */
public record AutoLocateRequest(List<Long> placeIds) {}
