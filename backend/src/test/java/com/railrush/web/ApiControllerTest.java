package com.railrush.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Timeout(120)
class ApiControllerTest {

    @Autowired
    MockMvc mvc;

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"mode\":\"ATOMIC\",\"users\":0}",
            "{\"mode\":\"ATOMIC\",\"users\":5001}",
            "{\"mode\":\"ATOMIC\",\"seats\":0}",
            "{\"mode\":\"ATOMIC\",\"seats\":1001}",
            "{\"mode\":\"ATOMIC\",\"threadPoolSize\":0}",
            "{\"mode\":\"ATOMIC\",\"threadPoolSize\":201}",
            "{\"mode\":\"ATOMIC\",\"paymentFailureRate\":-0.1}",
            "{\"mode\":\"ATOMIC\",\"paymentFailureRate\":1.5}",
            "{\"mode\":\"ATOMIC\",\"paymentSlots\":0}",
            "{\"mode\":\"ATOMIC\",\"speed\":0}",
            "{\"mode\":\"NONSENSE\"}",
            "{}",
            "not json"
    })
    void invalidInputReturns400WithMessage(String body) throws Exception {
        mvc.perform(post("/api/simulations").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test
    void listsFourModes() throws Exception {
        mvc.perform(get("/api/modes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4));
    }

    @Test
    void simulationRunsToCompletion() throws Exception {
        String response = mvc.perform(post("/api/simulations").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mode\":\"SYNCHRONIZED\",\"seats\":20,\"users\":100,\"speed\":50}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String url = "/api/simulations/" + new ObjectMapper().readTree(response).get("simulationId").asText();

        String state = "RUNNING";
        for (int i = 0; i < 200 && state.equals("RUNNING"); i++) {
            Thread.sleep(50);
            state = new ObjectMapper().readTree(mvc.perform(get(url)).andReturn()
                    .getResponse().getContentAsString()).get("status").asText();
        }
        assertEquals("DONE", state);
        mvc.perform(get(url)).andExpect(jsonPath("$.integrity.passed").value(true));
        mvc.perform(get(url + "/seats")).andExpect(jsonPath("$.length()").value(20));
    }

    @Test
    void unknownSimulationReturns404() throws Exception {
        mvc.perform(get("/api/simulations/nope")).andExpect(status().isNotFound());
    }

    @Test
    void frontendOriginIsAllowed() throws Exception {
        mvc.perform(options("/api/simulations")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
    }
}
