#!/bin/bash
#
#
# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
#
cd `dirname $0`/.. || exit 1

rm -rf target/site/home
mkdir -p target/site/
rm -rf docs/gremlint/dist docs/gremlator/dist

pushd gremlin-js || exit 1

npx -y npm@10.9.4 ci --no-audit --no-fund || exit 1
npx -y npm@10.9.4 run build -w gremlint || exit 1

popd || exit 1

pushd docs/gremlint || exit 1

echo "npm: $(npm -version)"
npm install || exit 1
npm run build || exit 1

popd || exit 1

pushd docs/gremlator || exit 1

echo "npm: $(npm -version)"
npm install || exit 1
npm run build || exit 1

popd || exit 1

hash rsync 2> /dev/null

if [ $? -eq 0 ]; then
  rsync -avq docs/site/home target/site --exclude template
  rsync -avq docs/gremlint/dist/ target/site/home/gremlint
  rsync -avq docs/gremlator/dist/ target/site/home/gremlator
else
  cp -R docs/site/home target/site
  cp -R docs/gremlint/dist/. target/site/home/gremlint
  cp -R docs/gremlator/dist/. target/site/home/gremlator
  rm -rf target/site/home/template
fi

echo "Home page site generated to $(cd target/site/home ; pwd)"
