/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * Compiles each formatted groovy output to the CONVERSION phase as the right-hand side of `def q =` and reports
 * every output Groovy rejects. A translations.json entry listed in known-rejections.json is a known corpus rejection
 * when both its output and its input are rejected; it is reported with the parser's message and does not fail the
 * run. Any other rejected output fails the run, and so does a listed entry whose input or output parses or that is no
 * longer in the corpus. Usage: groovy check.groovy <groovy.json> <known-rejections.json>
 */

import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import org.codehaus.groovy.control.CompilationFailedException
import org.codehaus.groovy.control.CompilationUnit
import org.codehaus.groovy.control.Phases

FLAVOR = 'groovy'

/** Returns Groovy's first error for the text, or null when it compiles. */
String parse(String text) {
    def unit = new CompilationUnit()
    unit.addSource('Q.groovy', 'def q = ' + text.replaceFirst(/;\s*$/, ''))
    try {
        unit.compile(Phases.CONVERSION)
        return null
    } catch (CompilationFailedException e) {
        return e.message.readLines().find { it.trim() && !it.startsWith('startup failed') } ?: e.message
    }
}

def results = new JsonSlurper().parse(new File(args[0]), 'UTF-8')
def known = new JsonSlurper().parse(new File(args[1]), 'UTF-8')
        .findAll { it.flavor == FLAVOR }
        .collectEntries { [("[${it.scenario}] #${it.index}".toString()): it.reason] }
def failures = []
def rejections = []
def present = [] as Set
results.each { result ->
    def output = result.output
    def label = "${result.id} ${JsonOutput.toJson(result.options)}"
    def entry = "[${result.scenario}] #${result.index}".toString()
    present << entry
    if (output == null) {
        failures << "failed: ${label}\n  format returned no text"
        return
    }
    String message = parse(output)
    if (!known.containsKey(entry)) {
        if (message != null) failures << "failed: ${label}\n${output}\n  ${message}"
    } else if (message == null) {
        failures << "failed: ${label} is listed in known-rejections.json, but its output parses"
    } else if (parse(result.input) == null) {
        failures << "failed: ${label}\n${output}\n  ${message}\n  listed in known-rejections.json, but its input parses"
    } else {
        rejections << "known corpus rejection: ${label}\n  ${message}\n  ${known[entry]}"
    }
}
known.keySet().findAll { !present.contains(it) }.each {
    failures << "failed: translations.json ${FLAVOR} ${it} is listed in known-rejections.json, but is no longer in the corpus"
}

println "${FLAVOR}: ${results.size()} outputs, ${failures.size()} failed, ${rejections.size()} known-rejected"
failures.each { println it }
rejections.each { println it }
if (failures) System.exit(1)
