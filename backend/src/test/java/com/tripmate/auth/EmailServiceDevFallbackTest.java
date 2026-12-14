package com.tripmate.auth;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class EmailServiceDevFallbackTest {

    // Port 1 refuses connections, so every send fails the way a rejected or unreachable Brevo would.
    private static final String UNREACHABLE = "http://127.0.0.1:1/v3/smtp/email";

    private EmailService service(String apiKey, boolean devFallback) {
        return new EmailService(UNREACHABLE, apiKey, "sender@example.com", "Suttru", devFallback);
    }

    @Test
    @DisplayName("without the dev fallback, an unreachable provider is still a 503")
    void failsWithoutFallback() {
        assertThrows(ResponseStatusException.class,
                () -> service("key", false).sendVerificationOtpEmail("a@example.com", "123456"));
    }

    @Test
    @DisplayName("with the dev fallback, a failing provider does not break the request")
    void fallbackSwallowsProviderFailure() {
        assertDoesNotThrow(() -> service("key", true).sendVerificationOtpEmail("a@example.com", "123456"));
        assertDoesNotThrow(() -> service("key", true).sendPasswordResetEmail("a@example.com", "http://x/reset"));
        assertDoesNotThrow(() -> service("key", true)
                .sendTripInvitationEmail("a@example.com", "Sam", "Goa", "VIEWER", "http://x/invite/abc"));
    }

    @Test
    @DisplayName("with the dev fallback, a missing API key does not break the request")
    void fallbackWorksWithoutKey() {
        assertDoesNotThrow(() -> service("", true).sendVerificationOtpEmail("a@example.com", "123456"));
    }

    @Test
    @DisplayName("without the dev fallback, a missing API key is still a 503")
    void missingKeyStillFailsWithoutFallback() {
        assertThrows(ResponseStatusException.class,
                () -> service("", false).sendVerificationOtpEmail("a@example.com", "123456"));
    }
}
